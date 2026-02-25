import { ValidationError } from "@/modules/kernel/domain";

const MIN_PAGE = 1;
const MIN_LIMIT = 1;
const MAX_LIMIT = 100;

export function validatePaginationParams(page: number, limit: number): void {
	const fieldErrors: Record<string, string[]> = {};

	if (!Number.isInteger(page) || page < MIN_PAGE) {
		fieldErrors["page"] = [`Page must be an integer >= ${MIN_PAGE}`];
	}

	if (!Number.isInteger(limit) || limit < MIN_LIMIT || limit > MAX_LIMIT) {
		fieldErrors["limit"] = [
			`Limit must be an integer between ${MIN_LIMIT} and ${MAX_LIMIT}`,
		];
	}

	if (Object.keys(fieldErrors).length > 0) {
		throw new ValidationError("Invalid pagination parameters", { fieldErrors });
	}
}
