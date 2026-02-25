import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UserKind } from "@/modules/users/domain";

vi.mock("server-only", () => ({}));

interface QueryChain {
	from: () => QueryChain;
	leftJoin: () => QueryChain;
	where: (filter: unknown) => QueryChain;
	orderBy: () => QueryChain;
	limit: (n: number) => QueryChain;
	offset: (n: number) => QueryChain;
	innerJoin: () => QueryChain;
	groupBy: () => QueryChain;
	as: () => QueryChain;
}

interface MockDb {
	select: (fields: Record<string, unknown>) => QueryChain;
	capturedFields?: Record<string, unknown>;
	capturedWhereFilter?: unknown;
	capturedLimit?: number;
	capturedOffset?: number;
}

function createMockDb(): MockDb {
	const mockDb: MockDb = {
		select: vi.fn((fields: Record<string, unknown>) => {
			mockDb.capturedFields = fields;
			const chain: QueryChain = {
				from: () => chain,
				leftJoin: () => chain,
				where: (filter: unknown) => {
					mockDb.capturedWhereFilter = filter;
					return chain;
				},
				orderBy: () => chain,
				limit: (n: number) => {
					mockDb.capturedLimit = n;
					return chain;
				},
				offset: (n: number) => {
					mockDb.capturedOffset = n;
					return chain;
				},
				innerJoin: () => chain,
				groupBy: () => chain,
				as: () => chain,
			};
			return chain;
		}),
	};
	return mockDb;
}

describe("buildPagedUsersQuery", () => {
	beforeEach(() => {
		vi.resetModules();
	});

	describe("filtering", () => {
		it("applies no filter when neither kind nor search is provided", async () => {
			const { buildPagedUsersQuery } = await import(
				"@/modules/users/infrastructure/drizzle/user-listing-query"
			);

			const mockDb = createMockDb();

			buildPagedUsersQuery({
				db: mockDb as unknown as Parameters<
					typeof buildPagedUsersQuery
				>[0]["db"],
				page: 1,
				limit: 10,
			});

			expect(mockDb.capturedWhereFilter).toBeUndefined();
		});

		it("applies kind filter when only kind is provided", async () => {
			const { buildPagedUsersQuery } = await import(
				"@/modules/users/infrastructure/drizzle/user-listing-query"
			);

			const mockDb = createMockDb();
			const kind: UserKind = "internal";

			buildPagedUsersQuery({
				db: mockDb as unknown as Parameters<
					typeof buildPagedUsersQuery
				>[0]["db"],
				page: 1,
				limit: 10,
				kind,
			});

			expect(mockDb.capturedWhereFilter).toBeDefined();
		});

		it("applies kind filter for external users", async () => {
			const { buildPagedUsersQuery } = await import(
				"@/modules/users/infrastructure/drizzle/user-listing-query"
			);

			const mockDb = createMockDb();
			const kind: UserKind = "external";

			buildPagedUsersQuery({
				db: mockDb as unknown as Parameters<
					typeof buildPagedUsersQuery
				>[0]["db"],
				page: 1,
				limit: 10,
				kind,
			});

			expect(mockDb.capturedWhereFilter).toBeDefined();
		});

		it("applies search filter when only search is provided", async () => {
			const { buildPagedUsersQuery } = await import(
				"@/modules/users/infrastructure/drizzle/user-listing-query"
			);

			const mockDb = createMockDb();

			buildPagedUsersQuery({
				db: mockDb as unknown as Parameters<
					typeof buildPagedUsersQuery
				>[0]["db"],
				page: 1,
				limit: 10,
				search: "test@example.com",
			});

			expect(mockDb.capturedWhereFilter).toBeDefined();
		});

		it("applies combined filter when both kind and search are provided", async () => {
			const { buildPagedUsersQuery } = await import(
				"@/modules/users/infrastructure/drizzle/user-listing-query"
			);

			const mockDb = createMockDb();
			const kind: UserKind = "internal";

			buildPagedUsersQuery({
				db: mockDb as unknown as Parameters<
					typeof buildPagedUsersQuery
				>[0]["db"],
				page: 1,
				limit: 10,
				kind,
				search: "test",
			});

			expect(mockDb.capturedWhereFilter).toBeDefined();
		});

		it("handles empty search string by not applying search filter", async () => {
			const { buildPagedUsersQuery } = await import(
				"@/modules/users/infrastructure/drizzle/user-listing-query"
			);

			const mockDb = createMockDb();

			buildPagedUsersQuery({
				db: mockDb as unknown as Parameters<
					typeof buildPagedUsersQuery
				>[0]["db"],
				page: 1,
				limit: 10,
				search: "",
			});

			expect(mockDb.capturedWhereFilter).toBeUndefined();
		});
	});

	describe("pagination", () => {
		it("calculates correct offset for page 1", async () => {
			const { buildPagedUsersQuery } = await import(
				"@/modules/users/infrastructure/drizzle/user-listing-query"
			);

			const mockDb = createMockDb();

			buildPagedUsersQuery({
				db: mockDb as unknown as Parameters<
					typeof buildPagedUsersQuery
				>[0]["db"],
				page: 1,
				limit: 10,
			});

			expect(mockDb.capturedLimit).toBe(10);
			expect(mockDb.capturedOffset).toBe(0);
		});

		it("calculates correct offset for page 2", async () => {
			const { buildPagedUsersQuery } = await import(
				"@/modules/users/infrastructure/drizzle/user-listing-query"
			);

			const mockDb = createMockDb();

			buildPagedUsersQuery({
				db: mockDb as unknown as Parameters<
					typeof buildPagedUsersQuery
				>[0]["db"],
				page: 2,
				limit: 10,
			});

			expect(mockDb.capturedLimit).toBe(10);
			expect(mockDb.capturedOffset).toBe(10);
		});

		it("calculates correct offset for page 5 with limit 25", async () => {
			const { buildPagedUsersQuery } = await import(
				"@/modules/users/infrastructure/drizzle/user-listing-query"
			);

			const mockDb = createMockDb();

			buildPagedUsersQuery({
				db: mockDb as unknown as Parameters<
					typeof buildPagedUsersQuery
				>[0]["db"],
				page: 5,
				limit: 25,
			});

			expect(mockDb.capturedLimit).toBe(25);
			expect(mockDb.capturedOffset).toBe(100);
		});
	});

	describe("projections", () => {
		const expectedFields = [
			"id",
			"email",
			"phone",
			"name",
			"kind",
			"externalSource",
			"externalRef",
			"lastExternalVerificationAt",
			"isTotpEnabled",
			"lastMessageAt",
			"total",
		] as const;

		it.each(
			expectedFields,
		)("includes %s field in projection", async (field) => {
			const { buildPagedUsersQuery } = await import(
				"@/modules/users/infrastructure/drizzle/user-listing-query"
			);

			const mockDb = createMockDb();

			buildPagedUsersQuery({
				db: mockDb as unknown as Parameters<
					typeof buildPagedUsersQuery
				>[0]["db"],
				page: 1,
				limit: 10,
			});

			expect(mockDb.capturedFields).toHaveProperty(field);
		});
	});
});
