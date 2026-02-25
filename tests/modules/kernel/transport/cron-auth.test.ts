import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Logger } from "@/modules/kernel/observability";
import { authorizeCronRequest } from "@/modules/kernel/transport";

const { mockGetCronConfig } = vi.hoisted(() => ({
	mockGetCronConfig: vi.fn(),
}));

vi.mock("@/modules/kernel/config/cron", () => ({
	getCronConfig: mockGetCronConfig,
}));

const createMockLogger = (): Logger => ({
	debug: vi.fn(),
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn(),
});

describe("authorizeCronRequest", () => {
	beforeEach(() => {
		mockGetCronConfig.mockReset();
	});

	it("allows requests when auth is disabled", () => {
		mockGetCronConfig.mockReturnValue({
			cronSecret: null,
			requireAuth: false,
		});
		const logger = createMockLogger();
		const request = new Request("https://example.com/cron");

		const result = authorizeCronRequest({ request, logger });

		expect(result.authorized).toBe(true);
		expect(logger.error).not.toHaveBeenCalled();
	});

	it("rejects when auth is required but missing a configured secret", async () => {
		mockGetCronConfig.mockReturnValue({
			cronSecret: null,
			requireAuth: true,
		});
		const logger = createMockLogger();
		const request = new Request("https://example.com/cron");

		const result = authorizeCronRequest({ request, logger });

		expect(result.authorized).toBe(false);
		if (!result.authorized) {
			expect(result.response.status).toBe(401);
			expect(result.response.headers.get("Content-Type")).toBe(
				"application/json; charset=utf-8",
			);
			const body = await result.response.json();
			expect(body).toEqual({ error: "Unauthorized" });
		}
		expect(logger.error).toHaveBeenCalledWith({
			event: "cron.secret_not_configured",
		});
	});

	it("rejects when cron config parsing fails", async () => {
		mockGetCronConfig.mockImplementation(() => {
			throw new Error("Invalid configuration");
		});
		const logger = createMockLogger();
		const request = new Request("https://example.com/cron");

		const result = authorizeCronRequest({ request, logger });

		expect(result.authorized).toBe(false);
		if (!result.authorized) {
			expect(result.response.status).toBe(401);
		}
		expect(logger.error).toHaveBeenCalledWith({
			event: "cron.config_invalid",
			error: "Invalid configuration",
		});
	});

	it("accepts matching bearer token secrets", () => {
		mockGetCronConfig.mockReturnValue({
			cronSecret: "top-secret",
			requireAuth: true,
		});
		const logger = createMockLogger();
		const request = new Request("https://example.com/cron", {
			headers: {
				authorization: "Bearer top-secret",
			},
		});

		const result = authorizeCronRequest({ request, logger });

		expect(result.authorized).toBe(true);
	});

	it("rejects mismatched header secrets", async () => {
		mockGetCronConfig.mockReturnValue({
			cronSecret: "top-secret",
			requireAuth: true,
		});
		const logger = createMockLogger();
		const request = new Request("https://example.com/cron", {
			headers: {
				"x-cron-secret": "nope",
			},
		});

		const result = authorizeCronRequest({ request, logger });

		expect(result.authorized).toBe(false);
		if (!result.authorized) {
			expect(result.response.status).toBe(401);
			expect(result.response.headers.get("Content-Type")).toBe(
				"application/json; charset=utf-8",
			);
			const body = await result.response.json();
			expect(body).toEqual({ error: "Unauthorized" });
		}
	});

	it("accepts matching x-cron-secret header", () => {
		mockGetCronConfig.mockReturnValue({
			cronSecret: "top-secret",
			requireAuth: true,
		});
		const logger = createMockLogger();
		const request = new Request("https://example.com/cron", {
			headers: {
				"x-cron-secret": "top-secret",
			},
		});

		const result = authorizeCronRequest({ request, logger });

		expect(result.authorized).toBe(true);
	});

	it("ignores non-Bearer authorization header and falls through to x-cron-secret", () => {
		mockGetCronConfig.mockReturnValue({
			cronSecret: "top-secret",
			requireAuth: true,
		});
		const logger = createMockLogger();
		const request = new Request("https://example.com/cron", {
			headers: {
				authorization: "top-secret",
				"x-cron-secret": "top-secret",
			},
		});

		const result = authorizeCronRequest({ request, logger });

		expect(result.authorized).toBe(true);
	});

	it("rejects non-Bearer authorization header without x-cron-secret fallback", async () => {
		mockGetCronConfig.mockReturnValue({
			cronSecret: "top-secret",
			requireAuth: true,
		});
		const logger = createMockLogger();
		const request = new Request("https://example.com/cron", {
			headers: {
				authorization: "top-secret",
			},
		});

		const result = authorizeCronRequest({ request, logger });

		expect(result.authorized).toBe(false);
		if (!result.authorized) {
			expect(result.response.status).toBe(401);
		}
	});

	it("rejects when no secret is provided in headers", async () => {
		mockGetCronConfig.mockReturnValue({
			cronSecret: "top-secret",
			requireAuth: true,
		});
		const logger = createMockLogger();
		const request = new Request("https://example.com/cron");

		const result = authorizeCronRequest({ request, logger });

		expect(result.authorized).toBe(false);
		if (!result.authorized) {
			expect(result.response.status).toBe(401);
		}
	});

	it("rejects when secret length differs (timing-safe comparison)", async () => {
		mockGetCronConfig.mockReturnValue({
			cronSecret: "top-secret",
			requireAuth: true,
		});
		const logger = createMockLogger();
		const request = new Request("https://example.com/cron", {
			headers: {
				authorization: "Bearer short",
			},
		});

		const result = authorizeCronRequest({ request, logger });

		expect(result.authorized).toBe(false);
		if (!result.authorized) {
			expect(result.response.status).toBe(401);
		}
	});
});
