"use server";

import { after } from "next/server";
import { getAdminUseCases } from "@/app/composition/admin";
import { PERMISSION_KEYS } from "@/modules/admin";
import type { NormalizedEmail } from "@/modules/kernel";
import type { ChatId } from "@/modules/kernel/domain";
import { withAdminAction } from "../auth-utils";
import type { OverrideResult } from "./contracts";

const adminUseCases = getAdminUseCases();

export async function acquireOverride(chatId: ChatId): Promise<OverrideResult> {
	let capturedEmail: NormalizedEmail | undefined;

	const result = await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.MESSAGES_WRITE,
			fallbackError: "Failed to acquire override",
		},
		async ({ userId, email }) => {
			capturedEmail = email;
			const override = await adminUseCases.acquireAdminOverride({
				adminId: userId,
				adminEmail: email,
				chatId,
			});
			return { override };
		},
	);

	after(async () => {
		await adminUseCases.notifyAdminOverrideOutcome({
			adminEmail: capturedEmail,
			acquireResult: result.success ? result.override : null,
			error: result.success ? undefined : result.error,
		});
	});

	return result;
}
