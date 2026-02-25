import { z } from "zod";

export const messageSourceLabelSchema = z.enum([
	"admin",
	"ai",
	"sms",
	"whatsapp",
]);

export type MessageSourceLabel = z.infer<typeof messageSourceLabelSchema>;
