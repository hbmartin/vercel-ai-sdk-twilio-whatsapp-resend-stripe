import { describe, expect, it } from "vitest";
import {
	createParamsAdapter,
	parsePaginationParams,
} from "@/modules/kernel/transport/pagination";

function createMockParams(params: Record<string, string | null>) {
	return {
		get: (key: string) => params[key] ?? null,
	};
}

describe("parsePaginationParams", () => {
	describe("page parsing", () => {
		it("returns default page when not provided", () => {
			const result = parsePaginationParams(createMockParams({}));
			expect(result.page).toBe(1);
		});

		it("parses valid page number", () => {
			const result = parsePaginationParams(createMockParams({ page: "5" }));
			expect(result.page).toBe(5);
		});

		it("returns default page for NaN", () => {
			const result = parsePaginationParams(createMockParams({ page: "abc" }));
			expect(result.page).toBe(1);
		});

		it("returns default page for zero", () => {
			const result = parsePaginationParams(createMockParams({ page: "0" }));
			expect(result.page).toBe(1);
		});

		it("returns default page for negative numbers", () => {
			const result = parsePaginationParams(createMockParams({ page: "-1" }));
			expect(result.page).toBe(1);
		});

		it("truncates floating-point page strings", () => {
			const result = parsePaginationParams(createMockParams({ page: "2.5" }));
			expect(result.page).toBe(2);
		});
	});

	describe("limit parsing", () => {
		it("returns default limit when not provided", () => {
			const result = parsePaginationParams(createMockParams({}));
			expect(result.limit).toBe(15);
		});

		it("parses valid limit number", () => {
			const result = parsePaginationParams(createMockParams({ limit: "25" }));
			expect(result.limit).toBe(25);
		});

		it("returns default limit for NaN", () => {
			const result = parsePaginationParams(createMockParams({ limit: "xyz" }));
			expect(result.limit).toBe(15);
		});

		it("returns default limit for zero", () => {
			const result = parsePaginationParams(createMockParams({ limit: "0" }));
			expect(result.limit).toBe(15);
		});

		it("returns default limit for negative numbers", () => {
			const result = parsePaginationParams(createMockParams({ limit: "-10" }));
			expect(result.limit).toBe(15);
		});

		it("uses custom default limit from options", () => {
			const result = parsePaginationParams(createMockParams({}), {
				defaultLimit: 50,
			});
			expect(result.limit).toBe(50);
		});

		it("uses custom default limit for invalid values", () => {
			const result = parsePaginationParams(createMockParams({ limit: "abc" }), {
				defaultLimit: 30,
			});
			expect(result.limit).toBe(30);
		});
	});

	describe("search parsing", () => {
		it("returns undefined when search not provided", () => {
			const result = parsePaginationParams(createMockParams({}));
			expect(result.search).toBeUndefined();
		});

		it("parses search string", () => {
			const result = parsePaginationParams(
				createMockParams({ search: "test query" }),
			);
			expect(result.search).toBe("test query");
		});

		it("returns undefined for null search", () => {
			const result = parsePaginationParams(createMockParams({ search: null }));
			expect(result.search).toBeUndefined();
		});

		it("returns undefined for empty search string", () => {
			const result = parsePaginationParams(createMockParams({ search: "" }));
			expect(result.search).toBeUndefined();
		});

		it("returns undefined for whitespace search string", () => {
			const result = parsePaginationParams(createMockParams({ search: "   " }));
			expect(result.search).toBeUndefined();
		});
	});

	describe("combined parsing", () => {
		it("parses page, limit, and search correctly", () => {
			const result = parsePaginationParams(
				createMockParams({ page: "3", limit: "20", search: "hello" }),
			);
			expect(result).toEqual({ page: 3, limit: 20, search: "hello" });
		});

		it("works with URLSearchParams", () => {
			const params = new URLSearchParams("page=2&limit=10&search=foo");
			const result = parsePaginationParams(params);
			expect(result).toEqual({ page: 2, limit: 10, search: "foo" });
		});

		it("returns undefined search when not in URLSearchParams", () => {
			const params = new URLSearchParams("page=2&limit=10");
			const result = parsePaginationParams(params);
			expect(result).toEqual({ page: 2, limit: 10, search: undefined });
		});
	});
});

describe("createParamsAdapter", () => {
	it("returns string values from plain object", () => {
		const adapter = createParamsAdapter({ page: "5", limit: "10" });
		expect(adapter.get("page")).toBe("5");
		expect(adapter.get("limit")).toBe("10");
	});

	it("returns null for missing keys", () => {
		const adapter = createParamsAdapter({ page: "1" });
		expect(adapter.get("missing")).toBeNull();
	});

	it("returns null for undefined values", () => {
		const adapter = createParamsAdapter({ page: undefined });
		expect(adapter.get("page")).toBeNull();
	});

	it("treats empty strings as null", () => {
		const adapter = createParamsAdapter({ page: "" });
		expect(adapter.get("page")).toBeNull();
	});

	it("returns null for number values", () => {
		const adapter = createParamsAdapter({ page: 5 });
		expect(adapter.get("page")).toBeNull();
	});

	it("returns null for array values", () => {
		const adapter = createParamsAdapter({ page: ["1", "2"] });
		expect(adapter.get("page")).toBeNull();
	});

	it("returns null for object values", () => {
		const adapter = createParamsAdapter({ page: { nested: "value" } });
		expect(adapter.get("page")).toBeNull();
	});

	it("returns null for boolean values", () => {
		const adapter = createParamsAdapter({ enabled: true });
		expect(adapter.get("enabled")).toBeNull();
	});

	it("accepts interfaces with optional string properties", () => {
		interface SearchParams {
			page?: string;
			action?: string;
		}
		const params: SearchParams = { page: "2" };
		const adapter = createParamsAdapter(params);
		expect(adapter.get("page")).toBe("2");
		expect(adapter.get("action")).toBeNull();
	});

	it("works with parsePaginationParams", () => {
		interface SearchParams {
			page?: string;
			limit?: string;
			search?: string;
		}
		const params: SearchParams = { page: "3", limit: "25" };
		const result = parsePaginationParams(createParamsAdapter(params));
		expect(result).toEqual({ page: 3, limit: 25, search: undefined });
	});
});
