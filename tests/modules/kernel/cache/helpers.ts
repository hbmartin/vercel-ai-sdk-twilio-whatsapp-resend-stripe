import { vi } from "vitest";
import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";

export const buildCacheGateway = (
	overrides: Partial<CacheGateway> = {},
): CacheGateway => ({
	get: vi.fn().mockResolvedValue(null),
	set: vi.fn().mockResolvedValue(undefined),
	delete: vi.fn().mockResolvedValue(undefined),
	...overrides,
});
