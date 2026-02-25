import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { AuthLockoutConfig } from "@/modules/kernel/config/auth-lockout";
import { createUpstashAuthLockoutGateway } from "@/modules/kernel/infrastructure/auth-lockout/upstash-auth-lockout-gateway";

const lockoutConfig: AuthLockoutConfig = {
	userAxis: {
		maxFailures: 3,
		windowSeconds: 900,
		lockoutSeconds: 900,
	},
	ipAxis: {
		maxFailures: 10,
		windowSeconds: 900,
		lockoutSeconds: 900,
	},
	failClosedRetryAfterSeconds: 60,
};

function hash(value: string): string {
	return createHash("sha256").update(value).digest("hex");
}

function createRedisScriptClient() {
	const getStatusExec = vi.fn();
	const registerFailureExec = vi.fn();
	const clearFailuresExec = vi.fn();
	const scriptQueue = [
		{ exec: getStatusExec },
		{ exec: registerFailureExec },
		{ exec: clearFailuresExec },
	];

	const createScript = vi.fn(() => {
		const script = scriptQueue.shift();
		if (!script) {
			throw new TypeError("Unexpected createScript call");
		}
		return script;
	});

	return {
		createScript,
		getStatusExec,
		registerFailureExec,
		clearFailuresExec,
	};
}

describe("modules/kernel/infrastructure/auth-lockout/upstash-auth-lockout-gateway", () => {
	it("maps an initial unlocked status", async () => {
		const redis = createRedisScriptClient();
		redis.getStatusExec.mockResolvedValue([0, 0, 0, 3, 0]);
		const gateway = createUpstashAuthLockoutGateway({
			redis,
			config: lockoutConfig,
		});

		const status = await gateway.getStatus({
			scope: "password",
			userReference: "user@example.com",
		});

		expect(status).toEqual({
			state: "unlocked",
			remainingAttempts: 3,
		});
		expect(redis.getStatusExec).toHaveBeenCalledWith(
			[
				`auth:fail:password:user:${hash("user@example.com")}`,
				`auth:lock:password:user:${hash("user@example.com")}`,
			],
			["0", "3", "10"],
		);
	});

	it("maps threshold crossing to a locked status with retryAfterSeconds", async () => {
		const redis = createRedisScriptClient();
		redis.registerFailureExec.mockResolvedValue([1, 1, 900, 0, 1]);
		const gateway = createUpstashAuthLockoutGateway({
			redis,
			config: lockoutConfig,
		});

		const status = await gateway.registerFailure({
			scope: "password",
			userReference: "user@example.com",
			ipAddress: "203.0.113.10",
		});

		expect(status).toEqual({
			state: "justLocked",
			retryAfterSeconds: 900,
			lockedBy: "user",
		});
		expect(redis.registerFailureExec).toHaveBeenCalledWith(
			[
				`auth:fail:password:user:${hash("user@example.com")}`,
				`auth:lock:password:user:${hash("user@example.com")}`,
				`auth:fail:password:ip:${hash("203.0.113.10")}`,
				`auth:lock:password:ip:${hash("203.0.113.10")}`,
			],
			["1", "3", "10", "900", "900", "900", "900"],
		);
	});

	it("maps combined user+ip lockout", async () => {
		const redis = createRedisScriptClient();
		redis.getStatusExec.mockResolvedValue([1, 3, 120, 0, 0]);
		const gateway = createUpstashAuthLockoutGateway({
			redis,
			config: lockoutConfig,
		});

		const status = await gateway.getStatus({
			scope: "totp",
			userReference: "user-1",
			ipAddress: "203.0.113.10",
		});

		expect(status).toEqual({
			state: "locked",
			retryAfterSeconds: 120,
			lockedBy: "both",
		});
	});

	it("clears failure counters and lock keys", async () => {
		const redis = createRedisScriptClient();
		redis.clearFailuresExec.mockResolvedValue(1);
		const gateway = createUpstashAuthLockoutGateway({
			redis,
			config: lockoutConfig,
		});

		await gateway.clearFailures({
			scope: "totp",
			userReference: "user-1",
			ipAddress: "203.0.113.10",
		});

		expect(redis.clearFailuresExec).toHaveBeenCalledWith(
			[
				`auth:fail:totp:user:${hash("user-1")}`,
				`auth:lock:totp:user:${hash("user-1")}`,
				`auth:fail:totp:ip:${hash("203.0.113.10")}`,
				`auth:lock:totp:ip:${hash("203.0.113.10")}`,
			],
			["1"],
		);
	});

	it("propagates script errors", async () => {
		const redis = createRedisScriptClient();
		redis.registerFailureExec.mockRejectedValue(new Error("redis unavailable"));
		const gateway = createUpstashAuthLockoutGateway({
			redis,
			config: lockoutConfig,
		});

		await expect(
			gateway.registerFailure({
				scope: "password",
				userReference: "user@example.com",
			}),
		).rejects.toThrow("redis unavailable");
	});
});
