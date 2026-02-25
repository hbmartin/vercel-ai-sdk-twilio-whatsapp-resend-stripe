import { describe, expect, it, vi } from "vitest";
import {
	tryMapPermissionKey,
	tryMapScope,
} from "@/modules/admin/infrastructure/drizzle/permission-mappers";
import type { Logger } from "@/modules/kernel/observability";

function createLogger(): Logger {
	return {
		debug: vi.fn(),
		info: vi.fn(),
		warn: vi.fn(),
		error: vi.fn(),
	};
}

describe("permission-mappers", () => {
	it("maps valid permission key and logs invalid key", () => {
		const logger = createLogger();

		const valid = tryMapPermissionKey({
			value: "admin:users:read",
			logger,
			eventName: "invalid.permission",
		});
		expect(valid).toBe("admin:users:read");

		const invalid = tryMapPermissionKey({
			value: "not-a-permission",
			logger,
			eventName: "invalid.permission",
		});
		expect(invalid).toBeUndefined();
		expect(logger.error).toHaveBeenCalledWith({
			event: "invalid.permission",
			details: { permissionKey: "not-a-permission" },
		});
	});

	it("maps valid scope and logs invalid scope type or id", () => {
		const logger = createLogger();

		const globalScope = tryMapScope({
			scopeType: "global",
			scopeId: null,
			logger,
			eventName: "invalid.scope",
		});
		expect(globalScope).toEqual({ scopeType: "global" });

		const invalidScopeType = tryMapScope({
			scopeType: "organization",
			scopeId: "org-1",
			logger,
			eventName: "invalid.scope",
		});
		expect(invalidScopeType).toBeUndefined();

		const invalidScopeId = tryMapScope({
			scopeType: "org",
			scopeId: null,
			logger,
			eventName: "invalid.scope",
		});
		expect(invalidScopeId).toBeUndefined();
		expect(logger.error).toHaveBeenCalledTimes(2);
	});
});
