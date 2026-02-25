export const LLM_LIMITS = {
	/** Timeout in milliseconds for LLM calls. */
	timeoutMs: 300_000,
	/** Maximum retries for transient model failures. */
	maxRetries: 2,
	/** Minimum response length to accept. */
	minResponseLength: 1,
} as const;
