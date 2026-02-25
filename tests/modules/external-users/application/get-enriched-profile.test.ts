import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ExternalUserAuthority } from "@/modules/external-users/application/ports/external-user-authority";
import { createGetEnrichedProfile } from "@/modules/external-users/application/use-cases/get-enriched-profile";
import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import { asExternalRef } from "@/modules/users/domain/external-service";
import { createInMemoryCacheGateway } from "@/tests/mocks/cache/in-memory-cache-gateway";

function buildAuthority(
	overrides: Partial<ExternalUserAuthority> = {},
): ExternalUserAuthority {
	return {
		authorizeAndGetUser: vi.fn().mockResolvedValue({ outcome: "unauthorized" }),
		updateUser: vi.fn().mockResolvedValue(undefined),
		updateInviteStatus: vi.fn().mockResolvedValue(undefined),
		listUsers: vi
			.fn()
			.mockResolvedValue({ items: [], hasMore: false, nextOffset: 0 }),
		getFilterListOptions: vi.fn().mockResolvedValue(undefined),
		...overrides,
	};
}

describe("getEnrichedProfile (cached)", () => {
	let cacheGateway: CacheGateway;

	beforeEach(() => {
		cacheGateway = createInMemoryCacheGateway();
	});

	it("returns profile from authority on cache miss", async () => {
		const profile = { "Job Title": "Partner", Industry: "Finance" };
		const authority = buildAuthority({
			getEnrichedProfile: vi.fn().mockResolvedValue(profile),
		});
		const getEnrichedProfile = createGetEnrichedProfile({
			externalUserAuthority: authority,
			cacheGateway,
		});

		const result = await getEnrichedProfile({
			externalRef: asExternalRef("rec-1"),
		});

		expect(result).toEqual(profile);
		expect(authority.getEnrichedProfile).toHaveBeenCalledOnce();
	});

	it("returns cached profile on subsequent calls", async () => {
		const profile = { "Job Title": "CEO" };
		const authority = buildAuthority({
			getEnrichedProfile: vi.fn().mockResolvedValue(profile),
		});
		const getEnrichedProfile = createGetEnrichedProfile({
			externalUserAuthority: authority,
			cacheGateway,
		});

		const ref = asExternalRef("rec-1");
		await getEnrichedProfile({ externalRef: ref });
		const result = await getEnrichedProfile({ externalRef: ref });

		expect(result).toEqual(profile);
		expect(authority.getEnrichedProfile).toHaveBeenCalledOnce();
	});

	it("does not cache null results", async () => {
		const authority = buildAuthority({
			getEnrichedProfile: vi.fn().mockResolvedValue(null),
		});
		const getEnrichedProfile = createGetEnrichedProfile({
			externalUserAuthority: authority,
			cacheGateway,
		});

		const ref = asExternalRef("rec-missing");
		await getEnrichedProfile({ externalRef: ref });
		await getEnrichedProfile({ externalRef: ref });

		expect(authority.getEnrichedProfile).toHaveBeenCalledTimes(2);
	});

	it("caches separately per externalRef", async () => {
		const authority = buildAuthority({
			getEnrichedProfile: vi
				.fn()
				.mockResolvedValueOnce({ "Job Title": "Partner" })
				.mockResolvedValueOnce({ "Job Title": "CEO" }),
		});
		const getEnrichedProfile = createGetEnrichedProfile({
			externalUserAuthority: authority,
			cacheGateway,
		});

		const result1 = await getEnrichedProfile({
			externalRef: asExternalRef("rec-1"),
		});
		const result2 = await getEnrichedProfile({
			externalRef: asExternalRef("rec-2"),
		});

		expect(result1).toEqual({ "Job Title": "Partner" });
		expect(result2).toEqual({ "Job Title": "CEO" });
		expect(authority.getEnrichedProfile).toHaveBeenCalledTimes(2);
	});

	it("expires cache after 1 hour", async () => {
		vi.useFakeTimers();
		try {
			const clock = {
				now: () => new Date(vi.getMockedSystemTime()?.valueOf() ?? Date.now()),
			};
			const timedCacheGateway = createInMemoryCacheGateway({ clock });
			const authority = buildAuthority({
				getEnrichedProfile: vi
					.fn()
					.mockResolvedValueOnce({ "Job Title": "Partner" })
					.mockResolvedValueOnce({ "Job Title": "CEO" }),
			});
			const getEnrichedProfile = createGetEnrichedProfile({
				externalUserAuthority: authority,
				cacheGateway: timedCacheGateway,
			});

			const ref = asExternalRef("rec-1");
			const first = await getEnrichedProfile({ externalRef: ref });
			expect(first).toEqual({ "Job Title": "Partner" });

			vi.advanceTimersByTime(3600 * 1000 + 1);

			const second = await getEnrichedProfile({ externalRef: ref });
			expect(second).toEqual({ "Job Title": "CEO" });
			expect(authority.getEnrichedProfile).toHaveBeenCalledTimes(2);
		} finally {
			vi.useRealTimers();
		}
	});

	it("falls back to null when authority has no getEnrichedProfile", async () => {
		const authority = buildAuthority();
		const getEnrichedProfile = createGetEnrichedProfile({
			externalUserAuthority: authority,
			cacheGateway,
		});

		const result = await getEnrichedProfile({
			externalRef: asExternalRef("rec-1"),
		});

		expect(result).toBeNull();
	});
});
