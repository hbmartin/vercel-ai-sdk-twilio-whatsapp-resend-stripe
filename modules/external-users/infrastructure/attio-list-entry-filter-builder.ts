import { type AttioFilter, filters, type ListId } from "attio-ts-sdk";

export interface BuildStatusListEntryFilterParams {
	listId: ListId;
	statusId: string;
	statusAttributeSlug: string;
	search?: string;
}

interface BuildParentRecordIdPathFilterParams {
	listId: ListId;
	recordId: string;
}

export function buildParentRecordIdPathFilter(
	params: BuildParentRecordIdPathFilterParams,
): AttioFilter {
	return filters.path(
		[
			[params.listId, "parent_record"],
			["people", "record_id"],
		],
		{ value: params.recordId },
	);
}

function buildStatusSearchFilter(params: {
	listId: ListId;
	search: string;
}): AttioFilter {
	return filters.or(
		filters.path(
			[
				[params.listId, "parent_record"],
				["people", "name"],
			],
			{ full_name: { $contains: params.search } },
		),
		filters.path(
			[
				[params.listId, "parent_record"],
				["people", "email_addresses"],
			],
			{ email_address: { $contains: params.search } },
		),
		filters.path(
			[
				[params.listId, "parent_record"],
				["people", "phone_numbers"],
			],
			{ phone_number: { $contains: params.search } },
		),
		buildParentRecordIdPathFilter({
			listId: params.listId,
			recordId: params.search,
		}),
	);
}

export function buildStatusListEntryFilter(
	params: BuildStatusListEntryFilterParams,
): AttioFilter {
	const normalizedSearch = params.search?.trim();
	const baseFilter = filters.eq(params.statusAttributeSlug, params.statusId);

	if (!normalizedSearch) {
		return baseFilter;
	}

	return filters.and(
		baseFilter,
		buildStatusSearchFilter({
			listId: params.listId,
			search: normalizedSearch,
		}),
	);
}
