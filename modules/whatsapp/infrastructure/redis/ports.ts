/**
 * Rate limit result from a limit check.
 */
export interface RateLimitResult {
	/** Whether the request is allowed */
	success: boolean;
	/** Remaining requests in window (for headers) */
	remaining: number;
	/** Unix timestamp when limit resets */
	reset: number;
	/** Pending analytics promise to use with waitUntil in serverless */
	pending?: Promise<unknown>;
}

/**
 * Rate limiter port interface - abstracts over rate limiting strategy.
 */
export interface RateLimitPort {
	/**
	 * Check rate limit for a key, optionally consuming multiple tokens.
	 * Returns immediately with success=false if limit exceeded.
	 * @param key Unique identifier (e.g., user ID, IP address)
	 * @param count Number of tokens to consume (default: 1)
	 * @returns Result with success status and metadata
	 */
	limit(key: string, count?: number): Promise<RateLimitResult>;

	/**
	 * Block until rate limit tokens are available or timeout.
	 * Polls limit() with exponential backoff until success or timeout.
	 * @param key Unique identifier (e.g., user ID, IP address)
	 * @param timeoutMs Maximum time to wait for tokens
	 * @param count Number of tokens to consume (default: 1)
	 * @returns Result with success=false if timeout reached without acquiring tokens
	 */
	blockUntil(
		key: string,
		timeoutMs: number,
		count?: number,
	): Promise<RateLimitResult>;
}
