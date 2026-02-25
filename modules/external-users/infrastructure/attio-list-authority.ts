import {
	type AttioRecordLike,
	type AttioSdk,
	createAttioSdk,
	createListId,
	type EntryId,
	extractRecordId,
	type ListId,
	queryListEntries,
	queryRecords,
} from "attio-ts-sdk";
import { z } from "zod";
import { cacheAside } from "@/modules/kernel/application/cache/cache-aside";
import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import { filterListOptionsCachePolicy } from "../application/cache/filter-list-options-cache-policy";
import type {
	ExternalUserAuthority,
	ExternalUserAuthorityUser,
	FilterListOptions,
	FilterListStatus,
	ListUsersParams,
	ListUsersResult,
} from "../application/ports/external-user-authority";
import {
	attioPeopleObjectId,
	createAttioExternalUserAuthority,
	mapAttioRecordToAuthorityUser,
} from "./attio-external-user-authority";
import {
	buildParentRecordIdPathFilter,
	buildStatusListEntryFilter,
} from "./attio-list-entry-filter-builder";

const DEFAULT_PAGE_SIZE = 20;
const INVITE_STATUS_ENTRY_QUERY_LIMIT = 2;

export interface CreateAttioListAuthorityDependencies {
	apiKey: string;
	listId: string;
	inviteStatusId?: string | undefined;
	cacheGateway: CacheGateway;
	logger?: Logger;
	sdk?: AttioSdk;
	baseAuthority?: ExternalUserAuthority;
}

interface ListAuthorityRuntime {
	sdk: AttioSdk;
	listId: ListId;
	logger: Logger;
}

const listEntrySchema = z
	.object({
		parent_record_id: z.string(),
	})
	.passthrough();

const inviteStatusEntrySchema = z
	.object({
		parent_record_id: z.string(),
	})
	.passthrough();

const entryIdFieldSchema = z.object({
	id: z.object({ entry_id: z.string() }),
});

const attioEntryIdSchema = z.custom<EntryId>(
	(value) => typeof value === "string" && value.trim().length > 0,
	{ message: "Attio entry ID must be a non-empty string" },
);

function toAttioEntryId(entryId: string): EntryId {
	return attioEntryIdSchema.parse(entryId);
}

async function fetchFilterListOptions(
	runtime: ListAuthorityRuntime,
): Promise<FilterListOptions | null> {
	try {
		const attributes = await runtime.sdk.metadata.listAttributes({
			target: "lists",
			identifier: runtime.listId,
		});

		const statusAttribute = attributes.find((attr) => attr.type === "status");
		if (!statusAttribute) {
			runtime.logger.warn({
				event: "external_users.attio_list.no_status_attribute",
				details: { listId: runtime.listId },
			});
			return null;
		}

		const statuses = await runtime.sdk.metadata.getAttributeStatuses({
			target: "lists",
			identifier: runtime.listId,
			attribute: statusAttribute.api_slug,
		});

		const mappedStatuses: FilterListStatus[] = statuses.map((status) => ({
			id: status.id.status_id,
			title: status.title,
		}));

		runtime.logger.info({
			event: "external_users.attio_list.filter_options_fetched",
			details: {
				listId: runtime.listId,
				attributeId: statusAttribute.id.attribute_id,
				statusCount: mappedStatuses.length,
			},
		});

		return {
			attributeId: statusAttribute.id.attribute_id,
			attributeSlug: statusAttribute.api_slug,
			statuses: mappedStatuses,
		};
	} catch (error) {
		runtime.logger.error({
			event: "external_users.attio_list.filter_options_fetch_failed",
			error: error instanceof Error ? error.message : String(error),
			exception: error instanceof Error ? error : undefined,
			details: { listId: runtime.listId },
		});
		return null;
	}
}

function mapAttioRecordsByRecordId(params: {
	runtime: ListAuthorityRuntime;
	records: AttioRecordLike[];
}): Map<string, ExternalUserAuthorityUser> {
	const usersByRecordId = new Map<string, ExternalUserAuthorityUser>();

	for (const record of params.records) {
		const recordId = extractRecordId(record);
		if (!recordId) {
			params.runtime.logger.warn({
				event: "external_users.attio_list.record_missing_id",
				details: { listId: params.runtime.listId },
			});
			continue;
		}

		try {
			usersByRecordId.set(recordId, mapAttioRecordToAuthorityUser(record));
		} catch {
			// User did not have valid email or phone
		}
	}

	return usersByRecordId;
}

async function fetchUsersByRecordIds(params: {
	runtime: ListAuthorityRuntime;
	recordIds: string[];
}): Promise<ExternalUserAuthorityUser[]> {
	if (params.recordIds.length === 0) {
		return [];
	}

	const uniqueRecordIds = [...new Set(params.recordIds)];

	try {
		const records = await queryRecords({
			client: params.runtime.sdk.client,
			object: attioPeopleObjectId,
			filter: { record_id: { $in: uniqueRecordIds } },
			limit: uniqueRecordIds.length,
		});
		const usersByRecordId = mapAttioRecordsByRecordId({
			runtime: params.runtime,
			records,
		});
		const missingRecordIds = uniqueRecordIds.filter(
			(recordId) => !usersByRecordId.has(recordId),
		);

		for (const recordId of missingRecordIds) {
			params.runtime.logger.info({
				event: "external_users.attio_list.record_not_found",
				details: { recordId },
			});
		}

		return params.recordIds.flatMap((recordId) => {
			const user = usersByRecordId.get(recordId);
			return user ? [user] : [];
		});
	} catch (error) {
		params.runtime.logger.error({
			event: "external_users.attio_list.record_fetch_failed",
			error: error instanceof Error ? error.message : String(error),
			exception: error instanceof Error ? error : undefined,
			details: { recordIds: uniqueRecordIds },
		});
		throw error;
	}
}

async function getFilterListOptionsCached(params: {
	runtime: ListAuthorityRuntime;
	cacheGateway: CacheGateway;
	listId: string;
}): Promise<FilterListOptions | undefined> {
	const result = await cacheAside({
		cacheGateway: params.cacheGateway,
		policy: filterListOptionsCachePolicy,
		params: { listId: params.listId },
		loader: () => fetchFilterListOptions(params.runtime),
	});

	return result ?? undefined;
}

// biome-ignore lint/complexity/noExcessiveLinesPerFunction: detailed logging
async function listUsersWithStatusFilter(params: {
	runtime: ListAuthorityRuntime;
	listParams: ListUsersParams;
}): Promise<ListUsersResult> {
	const offset = Math.max(0, params.listParams.offset ?? 0);
	const limit = Math.max(1, params.listParams.limit ?? DEFAULT_PAGE_SIZE);
	const search = params.listParams.search?.trim() || undefined;
	const statusId = params.listParams.statusId;
	const statusAttributeSlug = params.listParams.statusAttributeSlug;

	if (!(statusId && statusAttributeSlug)) {
		return { items: [], hasMore: false, nextOffset: offset, total: 0 };
	}

	const filter = buildStatusListEntryFilter({
		listId: params.runtime.listId,
		statusId,
		statusAttributeSlug,
		...(search !== undefined && { search }),
	});
	params.runtime.logger.info({
		event: "external_users.attio_list.list_with_status_started",
		details: {
			listId: params.runtime.listId,
			statusId,
			statusAttributeSlug,
			offset,
			limit,
			hasSearch: Boolean(search),
			searchTerm: search ?? null,
		},
	});
	const entries = await queryStatusEntriesBatch({
		runtime: params.runtime,
		filter,
		statusId,
		statusAttributeSlug,
		search,
		offset,
		limit,
	});
	params.runtime.logger.info({
		event: "external_users.attio_list.list_with_status_completed",
		details: {
			listId: params.runtime.listId,
			statusId,
			statusAttributeSlug,
			offset,
			limit,
			hasSearch: Boolean(search),
			searchTerm: search ?? null,
			entriesCount: entries.length,
		},
	});
	if (entries.length === 0) {
		return {
			items: [],
			hasMore: false,
			nextOffset: offset,
		};
	}
	const items = await fetchUsersByRecordIds({
		runtime: params.runtime,
		recordIds: entries.map((entry) => entry.parent_record_id),
	});
	const dedupedItems = dedupeByExternalRef(items);
	const hasMore = entries.length === limit;
	const nextOffset = offset + entries.length;
	params.runtime.logger.info({
		event: "external_users.attio_list.list_with_status_succeeded",
		details: {
			listId: params.runtime.listId,
			statusId,
			statusAttributeSlug,
			offset,
			nextOffset,
			limit,
			hasSearch: Boolean(search),
			searchTerm: search ?? null,
			entriesFromApi: entries.length,
			usersResolved: items.length,
			returnedUsers: dedupedItems.length,
			hasMore,
		},
	});

	return {
		items: dedupedItems,
		hasMore,
		nextOffset,
	};
}

async function queryStatusEntriesBatch(params: {
	runtime: ListAuthorityRuntime;
	filter: ReturnType<typeof buildStatusListEntryFilter>;
	statusId: string;
	statusAttributeSlug: string;
	search: string | undefined;
	offset: number;
	limit: number;
}): Promise<z.infer<typeof listEntrySchema>[]> {
	params.runtime.logger.info({
		event: "external_users.attio_list.query_starting",
		details: {
			listId: params.runtime.listId,
			statusId: params.statusId,
			statusAttributeSlug: params.statusAttributeSlug,
			search: params.search ?? null,
			offset: params.offset,
			limit: params.limit,
			filter: JSON.stringify(params.filter),
		},
	});
	const entries = await queryListEntries({
		client: params.runtime.sdk.client,
		list: params.runtime.listId,
		filter: params.filter,
		offset: params.offset,
		limit: params.limit,
		itemSchema: listEntrySchema,
	});
	params.runtime.logger.info({
		event: "external_users.attio_list.query_completed",
		details: {
			listId: params.runtime.listId,
			entriesReturned: entries.length,
			parentRecordIds: entries.map((entry) => entry.parent_record_id),
		},
	});
	return entries;
}

function dedupeByExternalRef(
	items: ExternalUserAuthorityUser[],
): ExternalUserAuthorityUser[] {
	const seenExternalRefs = new Set<ExternalUserAuthorityUser["externalRef"]>();
	return items.filter((item) => {
		if (seenExternalRefs.has(item.externalRef)) {
			return false;
		}
		seenExternalRefs.add(item.externalRef);
		return true;
	});
}

async function updateInviteStatusInList(params: {
	runtime: ListAuthorityRuntime;
	cacheGateway: CacheGateway;
	listId: string;
	externalRef: string;
	inviteStatusId?: string | undefined;
}): Promise<void> {
	if (!params.inviteStatusId) {
		return;
	}

	try {
		const filterListOptions = await getInviteStatusAttributeOptions(params);
		if (!filterListOptions) {
			return;
		}

		const entry = await resolveSingleInviteStatusEntry(params);
		if (!entry) {
			return;
		}

		const { id } = entryIdFieldSchema.parse(entry);
		await applyInviteStatusUpdate({
			runtime: params.runtime,
			externalRef: params.externalRef,
			inviteStatusId: params.inviteStatusId,
			attributeSlug: filterListOptions.attributeSlug,
			entryId: id.entry_id,
		});
	} catch (error) {
		params.runtime.logger.error({
			event: "external_users.attio_list.invite_status_update_failed",
			error: error instanceof Error ? error.message : String(error),
			exception: error instanceof Error ? error : undefined,
			details: {
				externalRef: params.externalRef,
				statusId: params.inviteStatusId,
			},
		});
		throw error;
	}
}

async function getInviteStatusAttributeOptions(params: {
	runtime: ListAuthorityRuntime;
	cacheGateway: CacheGateway;
	listId: string;
	externalRef: string;
}): Promise<FilterListOptions | undefined> {
	const filterListOptions = await getFilterListOptionsCached({
		runtime: params.runtime,
		cacheGateway: params.cacheGateway,
		listId: params.listId,
	});
	if (filterListOptions) {
		return filterListOptions;
	}

	logInviteStatusUpdateSkipped({
		runtime: params.runtime,
		externalRef: params.externalRef,
		reason: "missing_status_attribute",
	});
	return;
}

async function resolveSingleInviteStatusEntry(params: {
	runtime: ListAuthorityRuntime;
	externalRef: string;
}): Promise<z.infer<typeof inviteStatusEntrySchema> | undefined> {
	const entries = await queryInviteStatusEntriesByExternalRef({
		runtime: params.runtime,
		externalRef: params.externalRef,
	});

	if (entries.length === 0) {
		logInviteStatusUpdateSkipped({
			runtime: params.runtime,
			externalRef: params.externalRef,
			reason: "list_entry_not_found",
		});
		return;
	}

	if (entries.length > 1) {
		logInviteStatusUpdateSkipped({
			runtime: params.runtime,
			externalRef: params.externalRef,
			reason: "multiple_list_entries",
			entryCount: entries.length,
		});
		return;
	}

	const [entry] = entries;
	return entry;
}

async function applyInviteStatusUpdate(params: {
	runtime: ListAuthorityRuntime;
	externalRef: string;
	inviteStatusId: string;
	attributeSlug: string;
	entryId: string;
}): Promise<void> {
	await params.runtime.sdk.lists.updateEntry({
		list: params.runtime.listId,
		entryId: toAttioEntryId(params.entryId),
		entryValues: {
			[params.attributeSlug]: [{ status: params.inviteStatusId }],
		},
	});

	params.runtime.logger.info({
		event: "external_users.attio_list.invite_status_updated",
		details: {
			externalRef: params.externalRef,
			entryId: params.entryId,
			attributeSlug: params.attributeSlug,
			statusId: params.inviteStatusId,
		},
	});
}

async function queryInviteStatusEntriesByExternalRef(params: {
	runtime: ListAuthorityRuntime;
	externalRef: string;
}): Promise<z.infer<typeof inviteStatusEntrySchema>[]> {
	return await queryListEntries({
		client: params.runtime.sdk.client,
		list: params.runtime.listId,
		filter: buildParentRecordIdPathFilter({
			listId: params.runtime.listId,
			recordId: params.externalRef,
		}),
		offset: 0,
		limit: INVITE_STATUS_ENTRY_QUERY_LIMIT,
		itemSchema: inviteStatusEntrySchema,
	});
}

function logInviteStatusUpdateSkipped(params: {
	runtime: ListAuthorityRuntime;
	externalRef: string;
	reason:
		| "missing_status_attribute"
		| "list_entry_not_found"
		| "multiple_list_entries";
	entryCount?: number | undefined;
}): void {
	const eventPayload = {
		event: "external_users.attio_list.invite_status_update_skipped",
		details: {
			externalRef: params.externalRef,
			reason: params.reason,
			entryCount: params.entryCount,
		},
	};
	if (params.reason === "list_entry_not_found") {
		params.runtime.logger.info(eventPayload);
		return;
	}
	params.runtime.logger.warn(eventPayload);
}

export function createAttioListAuthority(
	dependencies: CreateAttioListAuthorityDependencies,
): ExternalUserAuthority {
	const logger =
		dependencies.logger ?? createLogger("external-users.attio-list-authority");
	const sdk =
		dependencies.sdk ??
		createAttioSdk({
			config: { apiKey: dependencies.apiKey, throwOnError: true },
		});
	const baseAuthority =
		dependencies.baseAuthority ??
		createAttioExternalUserAuthority({
			apiKey: dependencies.apiKey,
			logger,
			sdk,
		});

	const runtime: ListAuthorityRuntime = {
		sdk,
		listId: createListId(dependencies.listId),
		logger,
	};

	return {
		authorizeAndGetUser: (params) => baseAuthority.authorizeAndGetUser(params),
		updateUser: (params) => baseAuthority.updateUser(params),
		updateInviteStatus: (params) =>
			updateInviteStatusInList({
				runtime,
				cacheGateway: dependencies.cacheGateway,
				listId: dependencies.listId,
				externalRef: params.externalRef,
				inviteStatusId: dependencies.inviteStatusId,
			}),
		listUsers: (params) => {
			if (params?.statusId && params.statusAttributeSlug) {
				return listUsersWithStatusFilter({
					runtime,
					listParams: params,
				});
			}
			logger.warn({
				event: "external_users.attio_list.required_status_filter_missing",
				details: { params },
			});
			return Promise.resolve({
				items: [],
				hasMore: false,
				nextOffset: params?.offset ?? 0,
			});
		},
		async getFilterListOptions() {
			return await getFilterListOptionsCached({
				runtime,
				cacheGateway: dependencies.cacheGateway,
				listId: dependencies.listId,
			});
		},
		getEnrichedProfile: baseAuthority.getEnrichedProfile,
	};
}
