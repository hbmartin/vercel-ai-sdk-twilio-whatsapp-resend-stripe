import { z } from "zod";
import type { CachePolicy } from "@/modules/kernel/application/ports/cache-policy";
import type { UserId } from "@/modules/kernel/domain";
import { type AdminPermission, adminPermissionSchema } from "../../domain";

export interface AdminPermissionsCacheParams {
	userId: UserId;
}

export const adminPermissionsCachePolicy: CachePolicy<
	AdminPermissionsCacheParams,
	AdminPermission[]
> = {
	name: "admin.permissions.by_user",
	ttlSeconds: 900,
	buildKey: (params) => `acl:perms:${params.userId}`,
	schema: z.array(adminPermissionSchema),
};
