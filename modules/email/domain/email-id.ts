import { ensureNonEmptyId } from "@/modules/kernel/domain";

declare const EmailIdBrand: unique symbol;

export type EmailId = string & {
	readonly [EmailIdBrand]: typeof EmailIdBrand;
};

export function asEmailId(id: string): EmailId {
	ensureNonEmptyId(id, "EmailId");
	return id as EmailId;
}
