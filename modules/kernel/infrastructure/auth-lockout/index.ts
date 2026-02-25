import type { Redis } from "@upstash/redis";
import type { AuthLockoutGateway } from "@/modules/kernel/application/ports/auth-lockout-gateway";
import {
	type AuthLockoutConfig,
	getAuthLockoutConfig,
} from "@/modules/kernel/config/auth-lockout";
import { ConfigurationError } from "@/modules/kernel/domain";
import { getRedisClient } from "@/modules/kernel/infrastructure/redis";
import {
	createUpstashAuthLockoutGateway,
	type UpstashAuthLockoutGatewayOptions,
} from "./upstash-auth-lockout-gateway";

interface AuthLockoutGatewayOptions {
	redis?: Redis | null;
	config?: AuthLockoutConfig;
}

export function createAuthLockoutGateway(
	options: AuthLockoutGatewayOptions = {},
): AuthLockoutGateway {
	const redis = options.redis ?? getRedisClient();
	if (!redis) {
		throw new ConfigurationError(
			"Redis auth lockout is required. Configure KV_REST_API_URL and KV_REST_API_TOKEN, or inject a lockout gateway in tests.",
			{ missingEnvVars: ["KV_REST_API_URL", "KV_REST_API_TOKEN"] },
		);
	}

	const gatewayOptions: UpstashAuthLockoutGatewayOptions = {
		redis,
		config: options.config ?? getAuthLockoutConfig(),
	};

	return createUpstashAuthLockoutGateway(gatewayOptions);
}

export { createUpstashAuthLockoutGateway } from "./upstash-auth-lockout-gateway";
