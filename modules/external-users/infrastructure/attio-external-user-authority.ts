import {
	type AttioFilter,
	type AttioRecordLike,
	type AttioSdk,
	createAttioSdk,
	extractRecordId,
	filters,
	getFirstValue,
	type RecordId,
	type RecordObjectId,
	searchRecords,
	value,
} from "attio-ts-sdk";
import { z } from "zod";
import { normalizedEmailSchema } from "@/modules/kernel";
import {
	ConfigurationError,
	getNameFromEmail,
	toE164PhoneNumber,
	toUserName,
	ValidationError,
} from "@/modules/kernel/domain";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import {
	asExternalRef,
	externalServiceIdSchema,
} from "@/modules/users/domain/external-service";
import type {
	EnrichedExternalProfile,
	ExternalUserAuthority,
	ExternalUserAuthorityUser,
	ExternalUserAuthorizationResult,
	FilterListOptions,
	ListUsersParams,
	ListUsersResult,
} from "../application/ports/external-user-authority";

const ATTIO_OBJECT = "people";
const ATTIO_NAME_ATTRIBUTE = "name";
const ATTIO_EMAIL_ATTRIBUTE = "email_addresses";
const ATTIO_PHONE_ATTRIBUTE = "phone_numbers";
const ATTIO_SEARCH_LIMIT = 25;
const ATTIO_LIST_LIMIT = 100;
const ATTIO_EXTERNAL_SOURCE = externalServiceIdSchema.parse("attio");

const attioRecordIdSchema = z.custom<RecordId>(
	(value) => typeof value === "string" && value.trim().length > 0,
	{ message: "Attio record ID must be a non-empty string" },
);
const attioObjectIdSchema = z.custom<RecordObjectId>(
	(value) => value === ATTIO_OBJECT,
	{ message: `Attio object must be "${ATTIO_OBJECT}"` },
);
const attioNameValueSchema = z
	.object({
		first_name: z.string().min(1).optional(),
		full_name: z.string().min(1).optional(),
		value: z.string().min(1).optional(),
	})
	.passthrough();
const attioEmailValueSchema = z
	.object({
		email_address: z.string().min(1).optional(),
		original_email_address: z.string().min(1).optional(),
	})
	.passthrough();
const attioPhoneValueSchema = z
	.object({
		phone_number: z.string().min(1).optional(),
		original_phone_number: z.string().min(1).optional(),
	})
	.passthrough();

export interface CreateAttioExternalUserAuthorityDependencies {
	apiKey: string;
	logger?: Logger;
	sdk?: AttioSdk;
}

export const attioPeopleObjectId = attioObjectIdSchema.parse(ATTIO_OBJECT);

export function toAttioRecordId(recordId: string): RecordId {
	return attioRecordIdSchema.parse(recordId);
}

export function getErrorStatus(error: unknown): number | undefined {
	if (typeof error !== "object" || error === null) {
		return;
	}
	const maybeStatus = Reflect.get(error, "status");
	return typeof maybeStatus === "number" ? maybeStatus : undefined;
}

function readEmail(
	record: AttioRecordLike,
): ExternalUserAuthorityUser["email"] {
	const emailValue = getFirstValue(record, ATTIO_EMAIL_ATTRIBUTE, {
		schema: attioEmailValueSchema,
	});
	const emailRaw =
		emailValue?.email_address ?? emailValue?.original_email_address;

	if (!emailRaw) {
		throw new ValidationError("Attio record is missing email address", {
			fieldErrors: { email: ["Missing email_addresses value"] },
		});
	}

	return normalizedEmailSchema.parse(emailRaw);
}

function readPhone(
	record: AttioRecordLike,
): ExternalUserAuthorityUser["phone"] {
	const phoneValue = getFirstValue(record, ATTIO_PHONE_ATTRIBUTE, {
		schema: attioPhoneValueSchema,
	});
	const phoneRaw =
		phoneValue?.phone_number ?? phoneValue?.original_phone_number;

	if (!phoneRaw) {
		throw new ValidationError("Attio record is missing phone number", {
			fieldErrors: { phone: ["Missing phone_numbers value"] },
		});
	}

	return toE164PhoneNumber(phoneRaw);
}

function readName(
	record: AttioRecordLike,
	email: ExternalUserAuthorityUser["email"],
): ExternalUserAuthorityUser["name"] {
	const nameValue = getFirstValue(record, ATTIO_NAME_ATTRIBUTE, {
		schema: attioNameValueSchema,
	});
	const nameRaw =
		nameValue?.first_name ?? nameValue?.full_name ?? nameValue?.value;

	if (nameRaw) {
		return toUserName(nameRaw);
	}

	return getNameFromEmail(email);
}

export function mapAttioRecordToAuthorityUser(
	record: AttioRecordLike,
): ExternalUserAuthorityUser {
	const externalRefRaw = extractRecordId(record);
	if (!externalRefRaw) {
		throw new ValidationError("Attio record is missing record ID", {
			formErrors: ["Attio record ID is required"],
		});
	}

	const email = readEmail(record);
	return {
		name: readName(record, email),
		email,
		phone: readPhone(record),
		externalSource: ATTIO_EXTERNAL_SOURCE,
		externalRef: asExternalRef(externalRefRaw),
	};
}

function mapWithSkips(records: AttioRecordLike[]): ExternalUserAuthorityUser[] {
	return records.flatMap((record) => {
		try {
			const mapped = mapAttioRecordToAuthorityUser(record);
			return mapped ? [mapped] : [];
		} catch {
			// User did not have valid email or phone
			return [];
		}
	});
}

interface AttioAuthorityRuntime {
	logger: Logger;
	sdk: AttioSdk;
}

async function authorizeByExternalRef(params: {
	runtime: AttioAuthorityRuntime;
	phone: ExternalUserAuthorityUser["phone"];
	externalRef: string;
}): Promise<ExternalUserAuthorizationResult> {
	try {
		const record = await params.runtime.sdk.records.get({
			object: attioPeopleObjectId,
			recordId: toAttioRecordId(params.externalRef),
		});
		const authorityUser = mapAttioRecordToAuthorityUser(record);

		if (authorityUser.phone !== params.phone) {
			params.runtime.logger.info({
				event: "external_users.attio.authorize_phone_mismatch",
				details: {
					externalRef: params.externalRef,
					requestedPhone: params.phone,
					authorityPhone: authorityUser.phone,
				},
			});
			return { outcome: "unauthorized" };
		}

		params.runtime.logger.info({
			event: "external_users.attio.authorize_by_ref",
			details: {
				externalRef: authorityUser.externalRef,
				phone: authorityUser.phone,
			},
		});
		return { outcome: "authorized", user: authorityUser };
	} catch (error) {
		if (getErrorStatus(error) === 404) {
			params.runtime.logger.info({
				event: "external_users.attio.authorize_ref_not_found",
				details: { externalRef: params.externalRef, phone: params.phone },
			});
			return { outcome: "unauthorized" };
		}

		params.runtime.logger.error({
			event: "external_users.attio.authorize_by_ref_failed",
			error: error instanceof Error ? error.message : String(error),
			exception: error instanceof Error ? error : undefined,
			details: { externalRef: params.externalRef, phone: params.phone },
		});
		throw error;
	}
}

async function authorizeByPhoneSearch(params: {
	runtime: AttioAuthorityRuntime;
	phone: ExternalUserAuthorityUser["phone"];
}): Promise<ExternalUserAuthorizationResult> {
	const searchResults = await searchRecords({
		client: params.runtime.sdk.client,
		query: params.phone,
		objects: [ATTIO_OBJECT],
		limit: ATTIO_SEARCH_LIMIT,
	});
	const mappedResults = mapWithSkips(searchResults);
	const exactMatches = mappedResults.filter(
		(user) => user.phone === params.phone,
	);
	const [matchedUser] = exactMatches;

	if (exactMatches.length === 1 && matchedUser) {
		params.runtime.logger.info({
			event: "external_users.attio.authorize_by_phone",
			details: {
				phone: params.phone,
				externalRef: matchedUser.externalRef,
			},
		});
		return { outcome: "authorized", user: matchedUser };
	}

	params.runtime.logger.info({
		event: "external_users.attio.authorize_not_unique",
		details: {
			phone: params.phone,
			exactMatchCount: exactMatches.length,
		},
	});
	return { outcome: "unauthorized" };
}

async function updateAttioUser(params: {
	runtime: AttioAuthorityRuntime;
	user: ExternalUserAuthorityUser;
}): Promise<void> {
	try {
		await params.runtime.sdk.records.update({
			object: attioPeopleObjectId,
			recordId: toAttioRecordId(params.user.externalRef),
			values: {
				name: value.string(params.user.name),
				email_addresses: value.email(params.user.email),
				phone_numbers: [{ original_phone_number: params.user.phone }],
			},
		});
		params.runtime.logger.info({
			event: "external_users.attio.update_succeeded",
			details: {
				externalRef: params.user.externalRef,
				externalSource: params.user.externalSource,
			},
		});
	} catch (error) {
		if (getErrorStatus(error) === 404) {
			params.runtime.logger.warn({
				event: "external_users.attio.update_not_found",
				details: {
					externalRef: params.user.externalRef,
					externalSource: params.user.externalSource,
				},
			});
			return;
		}

		params.runtime.logger.error({
			event: "external_users.attio.update_failed",
			error: error instanceof Error ? error.message : String(error),
			exception: error instanceof Error ? error : undefined,
			details: {
				externalRef: params.user.externalRef,
				externalSource: params.user.externalSource,
			},
		});
		throw error;
	}
}

const DEFAULT_LIST_OFFSET = 0;

function buildSearchFilter(search: string): AttioFilter {
	const query = search.trim();
	return filters.or(
		filters.contains(ATTIO_NAME_ATTRIBUTE, query),
		{
			email_addresses: {
				email_address: { $contains: query },
			},
		},
		{
			phone_numbers: {
				phone_number: { $contains: query },
			},
		},
		filters.eq("record_id", query),
	);
}

function buildListUsersFilter(
	params: ListUsersParams | undefined,
): AttioFilter | undefined {
	const search = params?.search?.trim();
	if (!search) {
		return;
	}
	return buildSearchFilter(search);
}

async function listUsersPage(params: {
	runtime: AttioAuthorityRuntime;
	offset: number;
	limit: number;
	filter?: AttioFilter;
}): Promise<ListUsersResult> {
	const initialState: ListUsersScanState = {
		items: [],
		seenExternalRefs: new Set(),
		nextOffset: params.offset,
	};
	const { state, hasMore } = await collectListUsersPage({
		runtime: params.runtime,
		limit: params.limit,
		filter: params.filter,
		state: initialState,
	});
	return {
		items: state.items,
		hasMore,
		nextOffset: state.nextOffset,
	};
}

interface ListUsersScanState {
	items: ExternalUserAuthorityUser[];
	seenExternalRefs: Set<ExternalUserAuthorityUser["externalRef"]>;
	nextOffset: number;
}

interface SourceQueryBatchResult {
	consumedRows: AttioRecordLike[];
	hasMore: boolean;
}

async function querySourceRows(params: {
	runtime: AttioAuthorityRuntime;
	offset: number;
	sourceBatchLimit: number;
	filter?: AttioFilter | undefined;
}): Promise<SourceQueryBatchResult | null> {
	// paginate: false returns an array, but SDK types return a union
	const sourceRows = (await params.runtime.sdk.records.query({
		object: attioPeopleObjectId,
		paginate: false,
		limit: params.sourceBatchLimit + 1,
		offset: params.offset,
		...(params.filter && { filter: params.filter }),
	})) as AttioRecordLike[];
	if (sourceRows.length === 0) {
		return null;
	}
	const hasMore = sourceRows.length > params.sourceBatchLimit;
	return {
		hasMore,
		consumedRows: hasMore
			? sourceRows.slice(0, params.sourceBatchLimit)
			: sourceRows,
	};
}

function appendUniqueMappedUsers(params: {
	runtime: AttioAuthorityRuntime;
	rows: AttioRecordLike[];
	state: ListUsersScanState;
}): ListUsersScanState {
	const nextItems = [...params.state.items];
	const nextSeenExternalRefs = new Set(params.state.seenExternalRefs);
	for (const record of params.rows) {
		let mapped: ExternalUserAuthorityUser | undefined;
		try {
			mapped = mapAttioRecordToAuthorityUser(record);
		} catch {
			// User did not have valid email or phone
		}

		if (!(mapped && !nextSeenExternalRefs.has(mapped.externalRef))) {
			continue;
		}
		nextSeenExternalRefs.add(mapped.externalRef);
		nextItems.push(mapped);
	}
	return {
		items: nextItems,
		seenExternalRefs: nextSeenExternalRefs,
		nextOffset: params.state.nextOffset + params.rows.length,
	};
}

async function collectListUsersPage(params: {
	runtime: AttioAuthorityRuntime;
	limit: number;
	filter?: AttioFilter | undefined;
	state: ListUsersScanState;
}): Promise<{ state: ListUsersScanState; hasMore: boolean }> {
	if (params.state.items.length >= params.limit) {
		return { state: params.state, hasMore: true };
	}
	const remaining = params.limit - params.state.items.length;
	// Fetch one extra row so hasMore is derived from source rows, not mapped users.
	const sourceBatchLimit = Math.max(1, remaining);
	const batch = await querySourceRows({
		runtime: params.runtime,
		offset: params.state.nextOffset,
		sourceBatchLimit,
		filter: params.filter,
	});
	if (batch === null) {
		return { state: params.state, hasMore: false };
	}

	const nextState = appendUniqueMappedUsers({
		runtime: params.runtime,
		rows: batch.consumedRows,
		state: params.state,
	});
	if (!batch.hasMore || nextState.items.length >= params.limit) {
		return { state: nextState, hasMore: batch.hasMore };
	}
	return collectListUsersPage({
		runtime: params.runtime,
		limit: params.limit,
		filter: params.filter,
		state: nextState,
	});
}

const ENRICHMENT_EXCLUDED_SLUGS = new Set([
	ATTIO_NAME_ATTRIBUTE,
	ATTIO_EMAIL_ATTRIBUTE,
	ATTIO_PHONE_ATTRIBUTE,
]);

const attioTextValueShape = z.object({ value: z.string().min(1) });
const attioSelectValueShape = z.object({
	option: z.object({ title: z.string().min(1) }),
});
const attioLocationValueShape = z
	.object({
		locality: z.string().optional(),
		region: z.string().optional(),
	})
	.refine((v) => Boolean(v.locality) || Boolean(v.region));
const attioValueUnion = z.union([
	attioTextValueShape,
	attioSelectValueShape,
	attioLocationValueShape,
]);

export function formatAttributeKey(slug: string): string {
	return slug
		.split("_")
		.map((word) => word.charAt(0).toUpperCase() + word.slice(1))
		.join(" ");
}

function formatAttributeValue(raw: unknown): string | undefined {
	const parsed = attioValueUnion.safeParse(raw);
	if (!parsed.success) {
		if (typeof raw === "string" && raw.length > 0) {
			return raw;
		}
		return undefined;
	}
	const data = parsed.data;
	if ("option" in data) {
		return data.option.title;
	}
	if ("value" in data) {
		return data.value;
	}
	// location shape
	const parts = [data.locality, data.region].filter(Boolean);
	return parts.length > 0 ? parts.join(", ") : undefined;
}

function extractEnrichedProfile(
	record: AttioRecordLike,
): EnrichedExternalProfile {
	const profile: EnrichedExternalProfile = {};
	const values = (record as { values?: Record<string, unknown[]> }).values;
	if (!values) {
		return profile;
	}
	for (const [slug, entries] of Object.entries(values)) {
		if (ENRICHMENT_EXCLUDED_SLUGS.has(slug)) {
			continue;
		}
		const firstEntry = entries[0];
		if (firstEntry === undefined || firstEntry === null) {
			continue;
		}
		const formatted = formatAttributeValue(firstEntry);
		if (formatted) {
			profile[formatAttributeKey(slug)] = formatted;
		}
	}
	return profile;
}

async function getEnrichedProfileFromAttio(params: {
	runtime: AttioAuthorityRuntime;
	externalRef: string;
}): Promise<EnrichedExternalProfile | null> {
	try {
		const record = await params.runtime.sdk.records.get({
			object: attioPeopleObjectId,
			recordId: toAttioRecordId(params.externalRef),
		});
		params.runtime.logger.info({
			event: "external_users.attio.enriched_profile_fetched",
			details: { record },
		});
		return extractEnrichedProfile(record);
	} catch (error) {
		if (getErrorStatus(error) === 404) {
			params.runtime.logger.info({
				event: "external_users.attio.enriched_profile_not_found",
				details: { externalRef: params.externalRef },
			});
			return null;
		}
		params.runtime.logger.error({
			event: "external_users.attio.enriched_profile_failed",
			error: error instanceof Error ? error.message : String(error),
			exception: error instanceof Error ? error : undefined,
			details: { externalRef: params.externalRef },
		});
		return null;
	}
}

export function createAttioExternalUserAuthority(
	dependencies: CreateAttioExternalUserAuthorityDependencies,
): ExternalUserAuthority {
	const runtime: AttioAuthorityRuntime = {
		logger:
			dependencies.logger ?? createLogger("external-users.attio-authority"),
		sdk:
			dependencies.sdk ??
			createAttioSdk({
				config: { apiKey: dependencies.apiKey, throwOnError: true },
			}),
	};

	return {
		authorizeAndGetUser(params): Promise<ExternalUserAuthorizationResult> {
			if (params.externalRef) {
				return authorizeByExternalRef({
					runtime,
					phone: params.phone,
					externalRef: params.externalRef,
				});
			}

			return authorizeByPhoneSearch({ runtime, phone: params.phone });
		},
		updateUser(params): Promise<void> {
			return updateAttioUser({ runtime, user: params });
		},
		updateInviteStatus(): Promise<void> {
			return Promise.resolve();
		},
		async listUsers(params?: ListUsersParams): Promise<ListUsersResult> {
			if (params?.statusId || params?.statusAttributeSlug) {
				throw new ConfigurationError(
					"Status filtering is not supported for this authority",
					{
						module: "external-users",
						operation: "listUsers",
					},
				);
			}

			const offset = Math.max(0, params?.offset ?? DEFAULT_LIST_OFFSET);
			const limit = Math.max(1, params?.limit ?? ATTIO_LIST_LIMIT);
			const filter = buildListUsersFilter(params);
			const result = await listUsersPage({
				runtime,
				offset,
				limit,
				...(filter && { filter }),
			});
			runtime.logger.info({
				event: "external_users.attio.list_succeeded",
				details: {
					count: result.items.length,
					offset,
					limit,
					hasMore: result.hasMore,
					hasSearch: Boolean(params?.search?.trim()),
				},
			});
			return result;
		},
		getFilterListOptions(): Promise<FilterListOptions | undefined> {
			return Promise.resolve(undefined);
		},
		getEnrichedProfile(params): Promise<EnrichedExternalProfile | null> {
			return getEnrichedProfileFromAttio({
				runtime,
				externalRef: params.externalRef,
			});
		},
	};
}
