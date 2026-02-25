import { z } from "zod";

export const attachmentSchema = z.object({
	name: z.string(),
	url: z.string(),
	contentType: z.string(),
});

export type Attachment = z.infer<typeof attachmentSchema>;

export const attachmentsSchema = z.array(attachmentSchema);
