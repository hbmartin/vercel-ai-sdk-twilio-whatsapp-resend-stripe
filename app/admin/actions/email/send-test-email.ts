"use server";

import { createElement } from "react";
import { z } from "zod";
import { PERMISSION_KEYS } from "@/modules/admin";
import { TestEmailTemplate } from "@/modules/email/server";
import { normalizedEmailSchema } from "@/modules/kernel";
import {
	type EmailActionState,
	withEmailAction,
} from "../utilities/with-email-action";

export type SendTestEmailActionState = EmailActionState;

const sendTestEmailSchema = z.object({
	email: normalizedEmailSchema,
});

export const sendTestEmailAction = withEmailAction({
	permissionKey: PERMISSION_KEYS.USERS_WRITE,
	schema: sendTestEmailSchema,
	formFields: ["email"] as const,
	handler: async ({ data, deps }) => {
		const sentAt = deps.clock.now();
		const emailElement = createElement(TestEmailTemplate, {
			recipientEmail: data.email,
			sentAt,
		});

		await deps.emailGateway.sendEmail({
			to: data.email,
			subject: "Test Email from Admin Panel",
			react: emailElement,
		});

		return { success: true };
	},
});
