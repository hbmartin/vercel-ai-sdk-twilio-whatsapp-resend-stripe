export const WHATSAPP_LIMITS = {
	/**
	 * Maximum message length Twilio can accept for WhatsApp.
	 * Messages longer than this must be chunked into multiple sends.
	 */
	maxMessageLength: 1600,
	/**
	 * Delay in milliseconds between sending chunked messages.
	 */
	chunkDelayMs: 500,
	/**
	 * Twilio WhatsApp sender throughput target (messages per second).
	 * The WhatsApp Business API enforces sender-level throughput limits.
	 */
	senderRateLimitPerSecond: 80,
	/** Burst capacity for the sender token bucket. */
	senderRateLimitBurst: 80,
	/** Max time to wait for a sender token before failing. */
	senderRateLimitMaxWaitMs: 5000,
	/**
	 * Retry limits for outbound sends.
	 */
	retry: {
		maxAttempts: 3,
		baseDelayMs: 1000,
		maxDelayMs: 30_000,
	},
	/** Twilio client automatic retry count for 429 responses. */
	twilioAutoRetryMaxRetries: 3,
} as const;

export const WEBHOOK_LIMITS = {
	/** Twilio webhook retry count via URL fragment (#rc=N). Max 5. */
	twilioWebhookRetryCount: 5,
} as const;

export const RECONCILIATION_LIMITS = {
	staleThresholdHours: 12,
	batchSize: 100,
	concurrency: 5,
} as const;

export const TEMPLATE_LIMITS = {
	/** Maximum recipients in a single bulk send operation. */
	maxBulkRecipients: 250,
	/** Minimum seconds between sync operations to prevent API abuse. */
	syncCooldownSeconds: 30,
	/** Template list cache time-to-live in seconds. */
	cacheListTtlSeconds: 300,
} as const;
