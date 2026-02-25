import "server-only";

import { createHash } from "node:crypto";
import type { Redis } from "@upstash/redis";
import { z } from "zod";
import type {
	AuthLockoutGateway,
	AuthLockoutGatewayStatus,
	AuthLockoutLockedBy,
	AuthLockoutScope,
} from "@/modules/kernel/application/ports/auth-lockout-gateway";
import type { AuthLockoutConfig } from "@/modules/kernel/config/auth-lockout";
import { ConfigurationError } from "@/modules/kernel/domain";

const scriptResultSchema = z.tuple([
	z.number().int(),
	z.number().int(),
	z.number().int().nonnegative(),
	z.number().int().nonnegative(),
	z.number().int(),
]);

const LOCKED_BY_BY_CODE: Record<number, AuthLockoutLockedBy> = {
	0: "none",
	1: "user",
	2: "ip",
	3: "both",
};

const getStatusScriptSource = `
local hasIp = tonumber(ARGV[1]) == 1
local userLimit = tonumber(ARGV[2])
local ipLimit = tonumber(ARGV[3])

local userFailures = tonumber(redis.call("GET", KEYS[1])) or 0
local userLockTtlMs = redis.call("PTTL", KEYS[2])

local ipFailures = 0
local ipLockTtlMs = -2
if hasIp then
  ipFailures = tonumber(redis.call("GET", KEYS[3])) or 0
  ipLockTtlMs = redis.call("PTTL", KEYS[4])
end

local userLocked = userLockTtlMs > 0
local ipLocked = hasIp and ipLockTtlMs > 0

local lockedByCode = 0
if userLocked and ipLocked then
  lockedByCode = 3
elseif userLocked then
  lockedByCode = 1
elseif ipLocked then
  lockedByCode = 2
end

local isLocked = lockedByCode ~= 0
local retryAfterSeconds = 0
if isLocked then
  local longestMs = userLockTtlMs
  if ipLockTtlMs > longestMs then
    longestMs = ipLockTtlMs
  end
  if longestMs < 1 then
    longestMs = 1000
  end
  retryAfterSeconds = math.ceil(longestMs / 1000)
end

local userRemaining = userLimit - userFailures
if userRemaining < 0 then
  userRemaining = 0
end

local remaining = userRemaining
if hasIp then
  local ipRemaining = ipLimit - ipFailures
  if ipRemaining < 0 then
    ipRemaining = 0
  end
  if ipRemaining < remaining then
    remaining = ipRemaining
  end
end

if isLocked then
  remaining = 0
end

return { isLocked and 1 or 0, lockedByCode, retryAfterSeconds, remaining, 0 }
`;

const registerFailureScriptSource = `
local hasIp = tonumber(ARGV[1]) == 1
local userLimit = tonumber(ARGV[2])
local ipLimit = tonumber(ARGV[3])
local userWindowSeconds = tonumber(ARGV[4])
local ipWindowSeconds = tonumber(ARGV[5])
local userLockSeconds = tonumber(ARGV[6])
local ipLockSeconds = tonumber(ARGV[7])

local userLockTtlMs = redis.call("PTTL", KEYS[2])
local ipLockTtlMs = -2
if hasIp then
  ipLockTtlMs = redis.call("PTTL", KEYS[4])
end

local userLocked = userLockTtlMs > 0
local ipLocked = hasIp and ipLockTtlMs > 0
if userLocked or ipLocked then
  local lockedByCode = 0
  if userLocked and ipLocked then
    lockedByCode = 3
  elseif userLocked then
    lockedByCode = 1
  else
    lockedByCode = 2
  end

  local longestMs = userLockTtlMs
  if ipLockTtlMs > longestMs then
    longestMs = ipLockTtlMs
  end
  if longestMs < 1 then
    longestMs = 1000
  end

  return { 1, lockedByCode, math.ceil(longestMs / 1000), 0, 0 }
end

local justLocked = 0

local userFailures = redis.call("INCR", KEYS[1])
if userFailures == 1 then
  redis.call("EXPIRE", KEYS[1], userWindowSeconds)
end

if userFailures >= userLimit then
  redis.call("SET", KEYS[2], "1", "EX", userLockSeconds)
  userLockTtlMs = userLockSeconds * 1000
  userLocked = true
  justLocked = 1
end

local ipFailures = 0
if hasIp then
  ipFailures = redis.call("INCR", KEYS[3])
  if ipFailures == 1 then
    redis.call("EXPIRE", KEYS[3], ipWindowSeconds)
  end

  if ipFailures >= ipLimit then
    redis.call("SET", KEYS[4], "1", "EX", ipLockSeconds)
    ipLockTtlMs = ipLockSeconds * 1000
    ipLocked = true
    justLocked = 1
  end
end

local lockedByCode = 0
if userLocked and ipLocked then
  lockedByCode = 3
elseif userLocked then
  lockedByCode = 1
elseif ipLocked then
  lockedByCode = 2
end

local isLocked = lockedByCode ~= 0
local retryAfterSeconds = 0
if isLocked then
  local longestMs = userLockTtlMs
  if ipLockTtlMs > longestMs then
    longestMs = ipLockTtlMs
  end
  if longestMs < 1 then
    longestMs = 1000
  end
  retryAfterSeconds = math.ceil(longestMs / 1000)
end

local userRemaining = userLimit - userFailures
if userRemaining < 0 then
  userRemaining = 0
end

local remaining = userRemaining
if hasIp then
  local ipRemaining = ipLimit - ipFailures
  if ipRemaining < 0 then
    ipRemaining = 0
  end
  if ipRemaining < remaining then
    remaining = ipRemaining
  end
end

if isLocked then
  remaining = 0
end

return { isLocked and 1 or 0, lockedByCode, retryAfterSeconds, remaining, justLocked }
`;

const clearFailuresScriptSource = `
local hasIp = tonumber(ARGV[1]) == 1

redis.call("DEL", KEYS[1], KEYS[2])
if hasIp then
  redis.call("DEL", KEYS[3], KEYS[4])
end

return 1
`;

interface LockoutKeySet {
	keys: string[];
	hasIp: boolean;
}

type RedisScriptClient = Pick<Redis, "createScript">;

export interface UpstashAuthLockoutGatewayOptions {
	redis: RedisScriptClient;
	config: AuthLockoutConfig;
}

function toLockedBy(code: number): AuthLockoutLockedBy {
	const lockedBy = LOCKED_BY_BY_CODE[code];
	if (lockedBy) {
		return lockedBy;
	}

	throw new ConfigurationError("Invalid auth lockout script lockedBy code", {
		lockedByCode: code,
	});
}

function toGatewayStatus(result: unknown): AuthLockoutGatewayStatus {
	const [
		isLockedFlag,
		lockedByCode,
		retryAfterSeconds,
		remaining,
		justLockedFlag,
	] = scriptResultSchema.parse(result);

	if (isLockedFlag === 1) {
		const lockedBy = toLockedBy(lockedByCode);
		const retry = Math.max(1, retryAfterSeconds);
		if (justLockedFlag === 1) {
			return { state: "justLocked", retryAfterSeconds: retry, lockedBy };
		}
		return { state: "locked", retryAfterSeconds: retry, lockedBy };
	}

	return { state: "unlocked", remainingAttempts: remaining };
}

function hashLockoutDimension(value: string): string {
	return createHash("sha256").update(value).digest("hex");
}

function buildKeys(params: {
	scope: AuthLockoutScope;
	userReference: string;
	ipAddress?: string;
}): LockoutKeySet {
	const userHash = hashLockoutDimension(params.userReference);
	const keys = [
		`auth:fail:${params.scope}:user:${userHash}`,
		`auth:lock:${params.scope}:user:${userHash}`,
	];

	if (!params.ipAddress) {
		return { keys, hasIp: false };
	}

	const ipHash = hashLockoutDimension(params.ipAddress);
	return {
		hasIp: true,
		keys: [
			...keys,
			`auth:fail:${params.scope}:ip:${ipHash}`,
			`auth:lock:${params.scope}:ip:${ipHash}`,
		],
	};
}

function getCommonArgs(hasIp: boolean, config: AuthLockoutConfig): string[] {
	return [
		hasIp ? "1" : "0",
		String(config.userAxis.maxFailures),
		String(config.ipAxis.maxFailures),
	];
}

export function createUpstashAuthLockoutGateway(
	options: UpstashAuthLockoutGatewayOptions,
): AuthLockoutGateway {
	const getStatusScript = options.redis.createScript<unknown>(
		getStatusScriptSource,
	);
	const registerFailureScript = options.redis.createScript<unknown>(
		registerFailureScriptSource,
	);
	const clearFailuresScript = options.redis.createScript<number>(
		clearFailuresScriptSource,
	);

	return {
		async getStatus(params) {
			const keySet = buildKeys(params);
			const result = await getStatusScript.exec(
				keySet.keys,
				getCommonArgs(keySet.hasIp, options.config),
			);
			return toGatewayStatus(result);
		},
		async registerFailure(params) {
			const keySet = buildKeys(params);
			const args = [
				...getCommonArgs(keySet.hasIp, options.config),
				String(options.config.userAxis.windowSeconds),
				String(options.config.ipAxis.windowSeconds),
				String(options.config.userAxis.lockoutSeconds),
				String(options.config.ipAxis.lockoutSeconds),
			];
			const result = await registerFailureScript.exec(keySet.keys, args);
			return toGatewayStatus(result);
		},
		async clearFailures(params) {
			const keySet = buildKeys(params);
			await clearFailuresScript.exec(keySet.keys, [keySet.hasIp ? "1" : "0"]);
		},
	};
}
