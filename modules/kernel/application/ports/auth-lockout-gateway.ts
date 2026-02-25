export type AuthLockoutScope = "password" | "totp";

export type AuthLockoutLockedBy = "none" | "user" | "ip" | "both";

export type AuthLockoutGatewayStatus =
	| { state: "unlocked"; remainingAttempts: number }
	| {
			state: "locked";
			retryAfterSeconds: number;
			lockedBy: AuthLockoutLockedBy;
	  }
	| {
			state: "justLocked";
			retryAfterSeconds: number;
			lockedBy: AuthLockoutLockedBy;
	  };

export interface AuthLockoutGetStatusParams {
	scope: AuthLockoutScope;
	userReference: string;
	ipAddress?: string;
}

export interface AuthLockoutRegisterFailureParams {
	scope: AuthLockoutScope;
	userReference: string;
	ipAddress?: string;
}

export interface AuthLockoutClearFailuresParams {
	scope: AuthLockoutScope;
	userReference: string;
	ipAddress?: string;
}

export interface AuthLockoutGateway {
	getStatus(
		params: AuthLockoutGetStatusParams,
	): Promise<AuthLockoutGatewayStatus>;
	registerFailure(
		params: AuthLockoutRegisterFailureParams,
	): Promise<AuthLockoutGatewayStatus>;
	clearFailures(params: AuthLockoutClearFailuresParams): Promise<void>;
}
