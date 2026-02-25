import "server-only";

export interface AuthLockoutAxisConfig {
	maxFailures: number;
	windowSeconds: number;
	lockoutSeconds: number;
}

export interface AuthLockoutConfig {
	userAxis: AuthLockoutAxisConfig;
	ipAxis: AuthLockoutAxisConfig;
	failClosedRetryAfterSeconds: number;
}

const AUTH_LOCKOUT_CONFIG: AuthLockoutConfig = {
	userAxis: {
		maxFailures: 3,
		windowSeconds: 15 * 60,
		lockoutSeconds: 15 * 60,
	},
	ipAxis: {
		maxFailures: 10,
		windowSeconds: 15 * 60,
		lockoutSeconds: 15 * 60,
	},
	failClosedRetryAfterSeconds: 60,
};

export function getAuthLockoutConfig(): AuthLockoutConfig {
	return AUTH_LOCKOUT_CONFIG;
}
