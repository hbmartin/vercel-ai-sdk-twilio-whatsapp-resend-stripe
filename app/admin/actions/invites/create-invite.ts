"use server";

import { requireMembershipUseCases } from "@/app/composition/memberships";
import { getUserUseCases } from "@/app/composition/users";
import { PERMISSION_KEYS } from "@/modules/admin";
import { ValidationError } from "@/modules/kernel/domain";
import type { MembershipInviteWithToken } from "@/modules/memberships";
import { type ActionResult, withAdminAction } from "../auth-utils";
import { invitesActionLogger } from "./logger";
import {
	type CreateInviteParams,
	createInviteParamsSchema,
} from "./parse-create-invite-params";

interface CreateInviteData {
	invite: MembershipInviteWithToken;
	warning?: {
		code: "external_status_update_failed";
		message: string;
	};
}

export async function createInvite(
	params: CreateInviteParams,
): Promise<ActionResult<CreateInviteData>> {
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.INVITES_WRITE,
			fallbackError: "Failed to create invite",
		},
		async (session) => {
			const parsedParams = createInviteParamsSchema.safeParse(params);
			if (!parsedParams.success) {
				throw ValidationError.fromZodError(
					parsedParams.error,
					"Invalid create invite params",
				);
			}
			const validatedParams = parsedParams.data;

			invitesActionLogger.info({
				event: "admin.invite.create.started",
				details: {
					email: validatedParams.email,
					createdBy: session.userId,
				},
			});

			const useCases = requireMembershipUseCases();

			const result = await useCases.createInvite({
				email: validatedParams.email,
				name: validatedParams.name,
				phone: validatedParams.phone,
				createdBy: session.userId,
				externalRef: validatedParams.externalRef,
				externalSource: validatedParams.externalSource,
				trialDaysOverride: validatedParams.trialDaysOverride,
			});
			const userUseCases = getUserUseCases();
			await userUseCases.invalidateUserByExternalRefCache({
				externalSource: validatedParams.externalSource,
				externalRef: validatedParams.externalRef,
			});

			invitesActionLogger.info({
				event: "admin.invite.create.completed",
				details: {
					inviteId: result.invite.id,
					email: validatedParams.email,
					createdBy: session.userId,
				},
			});

			return result.warning
				? { invite: result.invite, warning: result.warning }
				: { invite: result.invite };
		},
	);
}
