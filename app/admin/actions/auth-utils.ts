"use server";

import { auth } from "@/app/(auth)/auth";
import { getAdminUseCases } from "@/app/composition/admin";
import type { PermissionKey, PermissionScopeParams } from "@/modules/admin";
import { type NormalizedEmail, normalizedEmailSchema } from "@/modules/kernel";
import type { UserId } from "@/modules/kernel/domain";
import { asUserId, isAppError } from "@/modules/kernel/domain";

const adminUseCases = getAdminUseCases();

/**
 * Authenticated session context for admin actions.
 */
export interface AuthSession {
	userId: UserId;
	email: NormalizedEmail;
}

/**
 * Standard result type for admin actions.
 */
export type ActionResult<T> =
	| ({ success: true } & T)
	| { success: false; error: string; code?: string };

/**
 * Options for withAdminAction helper.
 */
export interface WithAdminActionOptions {
	/** Permission required for this action */
	permissionKey: PermissionKey;
	/** Error message if action fails unexpectedly */
	fallbackError: string;
	/** Permission scope (defaults to global) */
	scope?: PermissionScopeParams;
}

/**
 * Result of asserting admin auth and permission.
 * Returns the session if authorized, or null if unauthorized/forbidden.
 */
export type AssertAdminAuthResult =
	| { authorized: true; session: AuthSession }
	| { authorized: false };

/**
 * Asserts admin authentication and permission.
 * Use this for form actions that need custom status handling.
 *
 * @returns The auth session if authorized, or null if unauthorized/forbidden
 */
export async function assertAdminAuth(
	permissionKey: PermissionKey,
): Promise<AssertAdminAuthResult> {
	const session = await auth();
	if (!session?.user?.id) {
		return { authorized: false };
	}

	const emailResult = normalizedEmailSchema.safeParse(session.user.email);
	if (!emailResult.success) {
		return { authorized: false };
	}

	const authSession: AuthSession = {
		userId: asUserId(session.user.id),
		email: emailResult.data,
	};

	try {
		await adminUseCases.assertPermission({
			actorUserId: authSession.userId,
			permissionKey,
			scope: { scopeType: "global" },
		});
		return { authorized: true, session: authSession };
	} catch {
		return { authorized: false };
	}
}

/**
 * Wraps an admin action with authentication and permission checks.
 *
 * Handles:
 * - Session validation
 * - Permission assertion
 * - Error mapping (AppError → code, ChatId errors → user-friendly message)
 */
export async function withAdminAction<T>(
	options: WithAdminActionOptions,
	action: (session: AuthSession) => T | Promise<T>,
): Promise<ActionResult<T>> {
	const session = await auth();
	if (!(session?.user?.id && session?.user?.email)) {
		return { success: false, error: "Unauthorized", code: "unauthorized" };
	}

	const emailResult = normalizedEmailSchema.safeParse(session.user.email);
	if (!emailResult.success) {
		return { success: false, error: "Unauthorized", code: "unauthorized" };
	}

	const authSession: AuthSession = {
		userId: asUserId(session.user.id),
		email: emailResult.data,
	};

	try {
		await adminUseCases.assertPermission({
			actorUserId: authSession.userId,
			permissionKey: options.permissionKey,
			scope: options.scope ?? { scopeType: "global" },
		});

		const result = await action(authSession);
		return { success: true, ...result };
	} catch (error) {
		if (isAppError(error)) {
			return {
				success: false,
				error: error.message,
				code: error.code,
			};
		}
		return {
			success: false,
			error: error instanceof Error ? error.message : options.fallbackError,
		};
	}
}
