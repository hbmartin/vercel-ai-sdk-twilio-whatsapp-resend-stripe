"use server";

import { createElement } from "react";
import { z } from "zod";
import { PERMISSION_KEYS } from "@/modules/admin";
import { brandHomepageUrl, brandName } from "@/modules/branding";
import { getBrandImageUrl } from "@/modules/email/config/server";
import { IntroductionEmailTemplate } from "@/modules/email/server";
import { normalizedEmailSchema } from "@/modules/kernel";
import { withEmailAction } from "../utilities/with-email-action";

const sendIntroductionSchema = z.object({
	user1Email: normalizedEmailSchema,
	user1Name: z.string().min(1).max(100),
	user2Email: normalizedEmailSchema,
	user2Name: z.string().min(1).max(100),
});

export const sendIntroductionAction = withEmailAction<
	typeof sendIntroductionSchema,
	"same_user" | "partial_send_failure"
>({
	permissionKey: PERMISSION_KEYS.INTRODUCTIONS_WRITE,
	schema: sendIntroductionSchema,
	formFields: ["user1Email", "user1Name", "user2Email", "user2Name"] as const,
	handler: async ({ data, deps }) => {
		if (data.user1Email === data.user2Email) {
			return { success: false, status: "same_user" };
		}

		const brandImageUrl = getBrandImageUrl();

		const emailToUser1 = createElement(IntroductionEmailTemplate, {
			recipientName: data.user1Name,
			otherPersonName: data.user2Name,
			brandImageUrl,
			brandHomepageUrl,
			brandName,
		});

		const emailToUser2 = createElement(IntroductionEmailTemplate, {
			recipientName: data.user2Name,
			otherPersonName: data.user1Name,
			brandImageUrl,
			brandHomepageUrl,
			brandName,
		});

		const results = await Promise.allSettled([
			deps.emailGateway.sendEmail({
				to: data.user1Email,
				subject: `Introduction: Meet ${data.user2Name}`,
				react: emailToUser1,
			}),
			deps.emailGateway.sendEmail({
				to: data.user2Email,
				subject: `Introduction: Meet ${data.user1Name}`,
				react: emailToUser2,
			}),
		]);

		const successCount = results.filter((r) => r.status === "fulfilled").length;
		const failureCount = results.filter((r) => r.status === "rejected").length;

		if (failureCount === results.length) {
			// All failed - rethrow first error to trigger standard error handling
			const firstRejected = results.find((r) => r.status === "rejected");
			if (firstRejected?.status === "rejected") {
				throw firstRejected.reason;
			}
		}

		if (successCount > 0 && failureCount > 0) {
			return { success: false, status: "partial_send_failure" };
		}

		return { success: true };
	},
});
