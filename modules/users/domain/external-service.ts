import { z } from "zod";

export const externalServiceIdSchema = z
	.string()
	.min(1)
	.brand<"ExternalServiceId">();

export type ExternalServiceId = z.infer<typeof externalServiceIdSchema>;

export const externalRefSchema = z.string().min(1).brand<"ExternalRef">();

export type ExternalRef = z.infer<typeof externalRefSchema>;

export function asExternalRef(value: string): ExternalRef {
	return externalRefSchema.parse(value);
}
