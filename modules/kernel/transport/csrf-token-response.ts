import { z } from "zod";

export const csrfTokenResponseSchema = z.object({
	csrfToken: z.string().min(1),
});
