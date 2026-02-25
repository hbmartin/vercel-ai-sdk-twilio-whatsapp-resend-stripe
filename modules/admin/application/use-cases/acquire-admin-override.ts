import type { AdminOverride } from "@/modules/admin/domain";
import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import { PERMISSION_KEYS } from "../../domain";
import { adminOverrideCachePolicy } from "../cache/admin-override-cache-policy";
import type { createAssertPermission } from "./assert-permission";

export interface AcquireAdminOverrideDependencies {
	cacheGateway: CacheGateway;
	clock: Clock;
	assertPermission: ReturnType<typeof createAssertPermission>;
}

export function createAcquireAdminOverride(
	dependencies: AcquireAdminOverrideDependencies,
) {
	return async function acquireAdminOverride(
		params: AdminOverride.Acquire.Params,
	): Promise<AdminOverride.Acquire.Result> {
		const { cacheGateway, clock, assertPermission } = dependencies;
		const { adminId, adminEmail, chatId } = params;

		await assertPermission({
			actorUserId: adminId,
			permissionKey: PERMISSION_KEYS.MESSAGES_WRITE,
		});

		const existing = await cacheGateway.get(adminOverrideCachePolicy, {
			chatId,
		});

		if (existing) {
			if (existing.adminId === adminId) {
				await cacheGateway.set(adminOverrideCachePolicy, { chatId }, existing);
				return { acquired: true };
			}
			return {
				acquired: false,
				heldBy: {
					adminId: existing.adminId,
					adminEmail: existing.adminEmail,
				},
			};
		}

		await cacheGateway.set(
			adminOverrideCachePolicy,
			{ chatId },
			{
				adminId,
				adminEmail,
				chatId,
				activatedAt: clock.now().getTime(),
			},
		);

		return { acquired: true };
	};
}
