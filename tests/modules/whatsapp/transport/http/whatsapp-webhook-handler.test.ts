import twilio from "twilio";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import { asMessageSid } from "@/modules/kernel/domain";
import type { WhatsAppLogger } from "@/modules/whatsapp/application/ports/whatsapp-logger";
import type { WhatsAppWebhookSignatureValidator } from "@/modules/whatsapp/application/ports/whatsapp-webhook-validator";
import type { TwilioConfig } from "@/modules/whatsapp/config";
import type { WhatsAppUseCases } from "@/modules/whatsapp/factory";
import {
	createWhatsAppWebhookHandler,
	type WhatsAppWebhookHandlerDependencies,
} from "@/modules/whatsapp/transport/http/whatsapp-webhook-handler";

vi.mock("@/modules/kernel/observability", () => {
	const noopLogger = {
		info: vi.fn(),
		warn: vi.fn(),
		error: vi.fn(),
		debug: vi.fn(),
		child: vi.fn().mockReturnThis(),
	};
	return {
		getRequestContext: () => ({
			startTime: Date.now() - 100,
			requestId: "test",
		}),
		createLogger: () => noopLogger,
	};
});

vi.mock("@opentelemetry/api", () => ({
	context: {
		active: vi.fn(() => ({})),
		with: vi.fn((_ctx, fn) => fn()),
	},
	trace: {
		getTracer: vi.fn(() => ({
			startActiveSpan: vi.fn((_name, cb) => {
				const span = {
					setAttribute: vi.fn(),
					end: vi.fn(),
				};
				cb(span);
			}),
		})),
	},
}));

const authToken = "test-auth-token-12345";
const baseWebhookUrl = "https://example.com/api/whatsapp";

function generateTwilioSignature(
	token: string,
	url: string,
	params: Record<string, string>,
): string {
	return twilio.getExpectedTwilioSignature(token, url, params);
}

function createMockLogger(): WhatsAppLogger {
	return {
		log: vi.fn(),
		child: vi.fn().mockReturnThis(),
	} as unknown as WhatsAppLogger;
}

function createMockSignatureValidator(): WhatsAppWebhookSignatureValidator {
	return {
		validateSignature: ({ signature, url, params }) =>
			twilio.validateRequest(authToken, signature, url, params),
	};
}

function createMockClock(now = new Date("2024-03-01T12:00:00Z")): Clock {
	return { now: () => now };
}

function createMockTwilioConfig(): TwilioConfig {
	return {
		authToken,
		accountSid: "AC123",
		whatsappNumber: "+15551234567",
		whatsappWebhookUrl: baseWebhookUrl,
		statusCallbackUrl: "https://example.com/status",
	};
}

function createMockUseCases(
	overrides: Partial<WhatsAppUseCases> = {},
): WhatsAppUseCases {
	return {
		createPendingWebhookLog: vi.fn().mockResolvedValue({ outcome: "created" }),
		handleWhatsAppWebhook: vi.fn().mockResolvedValue(undefined),
		saveWebhookLog: vi.fn().mockResolvedValue(undefined),
		...overrides,
	};
}

function createValidPayloadParams(): Record<string, string> {
	return {
		MessageSid: "SM00000000000000000000000000000123",
		From: "whatsapp:+15559876543",
		To: "whatsapp:+15551234567",
		Body: "Hello",
		WaId: "15559876543",
		NumMedia: "0",
	};
}

function createRequest(
	body: string,
	signature: string | null,
	url = baseWebhookUrl,
): Request {
	const headers = new Headers({
		"Content-Type": "application/x-www-form-urlencoded",
	});
	if (signature) {
		headers.set("x-twilio-signature", signature);
	}
	return new Request(url, {
		method: "POST",
		headers,
		body,
	});
}

function paramsToUrlEncoded(params: Record<string, string>): string {
	return new URLSearchParams(params).toString();
}

function createDependencies(
	overrides: Partial<WhatsAppWebhookHandlerDependencies> = {},
): WhatsAppWebhookHandlerDependencies {
	return {
		createUseCases: () => createMockUseCases(),
		signatureValidator: createMockSignatureValidator(),
		logger: createMockLogger(),
		getTwilioConfig: () => createMockTwilioConfig(),
		clock: createMockClock(),
		...overrides,
	};
}

describe("createWhatsAppWebhookHandler", () => {
	let deferredFns: Array<() => void>;
	let backgroundFns: Array<() => unknown>;

	beforeEach(() => {
		vi.clearAllMocks();
		deferredFns = [];
		backgroundFns = [];
	});

	const runInBackground = <T>(fn: () => T): T => {
		backgroundFns.push(fn);
		return fn();
	};

	const defer = (fn: () => void): void => {
		deferredFns.push(fn);
	};

	describe("successful webhook processing", () => {
		it("returns TwiML response for valid request", async () => {
			const params = createValidPayloadParams();
			const body = paramsToUrlEncoded(params);
			const signature = generateTwilioSignature(
				authToken,
				baseWebhookUrl,
				params,
			);
			const request = createRequest(body, signature);

			const dependencies = createDependencies();
			const handler = createWhatsAppWebhookHandler(dependencies);

			const response = await handler({ request, runInBackground, defer });

			expect(response.status).toBe(200);
			expect(response.headers.get("Content-Type")).toBe(
				"text/xml; charset=utf-8",
			);
			const text = await response.text();
			expect(text).toBe("<Response></Response>");
		});

		it("calls createPendingWebhookLog with payload", async () => {
			const params = createValidPayloadParams();
			const body = paramsToUrlEncoded(params);
			const signature = generateTwilioSignature(
				authToken,
				baseWebhookUrl,
				params,
			);
			const request = createRequest(body, signature);

			const mockUseCases = createMockUseCases();
			const dependencies = createDependencies({
				createUseCases: () => mockUseCases,
			});
			const handler = createWhatsAppWebhookHandler(dependencies);

			await handler({ request, runInBackground, defer });

			expect(mockUseCases.createPendingWebhookLog).toHaveBeenCalledWith(
				expect.objectContaining({
					requestUrl: baseWebhookUrl,
					payload: expect.objectContaining({
						messageSid: asMessageSid(params.MessageSid ?? ""),
					}),
				}),
			);
		});

		it("queues webhook processing in background", async () => {
			const params = createValidPayloadParams();
			const body = paramsToUrlEncoded(params);
			const signature = generateTwilioSignature(
				authToken,
				baseWebhookUrl,
				params,
			);
			const request = createRequest(body, signature);

			const mockUseCases = createMockUseCases();
			const dependencies = createDependencies({
				createUseCases: () => mockUseCases,
			});
			const handler = createWhatsAppWebhookHandler(dependencies);

			await handler({ request, runInBackground, defer });

			for (const fn of deferredFns) {
				fn();
			}

			await Promise.all(backgroundFns.map((fn) => fn()));

			expect(mockUseCases.handleWhatsAppWebhook).toHaveBeenCalled();
		});
	});

	describe("duplicate detection", () => {
		it("returns TwiML response when duplicate is detected", async () => {
			const params = createValidPayloadParams();
			const body = paramsToUrlEncoded(params);
			const signature = generateTwilioSignature(
				authToken,
				baseWebhookUrl,
				params,
			);
			const request = createRequest(body, signature);

			const mockUseCases = createMockUseCases({
				createPendingWebhookLog: vi
					.fn()
					.mockResolvedValue({ outcome: "duplicate" }),
			});
			const dependencies = createDependencies({
				createUseCases: () => mockUseCases,
			});
			const handler = createWhatsAppWebhookHandler(dependencies);

			const response = await handler({ request, runInBackground, defer });

			expect(response.status).toBe(200);
			const text = await response.text();
			expect(text).toBe("<Response></Response>");
		});

		it("does not process webhook when duplicate", async () => {
			const params = createValidPayloadParams();
			const body = paramsToUrlEncoded(params);
			const signature = generateTwilioSignature(
				authToken,
				baseWebhookUrl,
				params,
			);
			const request = createRequest(body, signature);

			const mockUseCases = createMockUseCases({
				createPendingWebhookLog: vi
					.fn()
					.mockResolvedValue({ outcome: "duplicate" }),
			});
			const dependencies = createDependencies({
				createUseCases: () => mockUseCases,
			});
			const handler = createWhatsAppWebhookHandler(dependencies);

			await handler({ request, runInBackground, defer });

			expect(mockUseCases.handleWhatsAppWebhook).not.toHaveBeenCalled();
		});

		it("logs duplicate skipped event", async () => {
			const params = createValidPayloadParams();
			const body = paramsToUrlEncoded(params);
			const signature = generateTwilioSignature(
				authToken,
				baseWebhookUrl,
				params,
			);
			const request = createRequest(body, signature);

			const logger = createMockLogger();
			const mockUseCases = createMockUseCases({
				createPendingWebhookLog: vi
					.fn()
					.mockResolvedValue({ outcome: "duplicate" }),
			});
			const dependencies = createDependencies({
				createUseCases: () => mockUseCases,
				logger,
			});
			const handler = createWhatsAppWebhookHandler(dependencies);

			await handler({ request, runInBackground, defer });

			expect(logger.log).toHaveBeenCalledWith(
				"info",
				expect.objectContaining({
					event: "whatsapp.inbound.duplicate_skipped",
				}),
			);
		});
	});

	describe("pending log errors", () => {
		it("returns TwiML response when pending log returns error outcome", async () => {
			const params = createValidPayloadParams();
			const body = paramsToUrlEncoded(params);
			const signature = generateTwilioSignature(
				authToken,
				baseWebhookUrl,
				params,
			);
			const request = createRequest(body, signature);

			const mockUseCases = createMockUseCases({
				createPendingWebhookLog: vi
					.fn()
					.mockResolvedValue({ outcome: "error" }),
			});
			const dependencies = createDependencies({
				createUseCases: () => mockUseCases,
			});
			const handler = createWhatsAppWebhookHandler(dependencies);

			const response = await handler({ request, runInBackground, defer });

			expect(response.status).toBe(200);
		});

		it("logs error when pending log fails", async () => {
			const params = createValidPayloadParams();
			const body = paramsToUrlEncoded(params);
			const signature = generateTwilioSignature(
				authToken,
				baseWebhookUrl,
				params,
			);
			const request = createRequest(body, signature);

			const logger = createMockLogger();
			const mockUseCases = createMockUseCases({
				createPendingWebhookLog: vi
					.fn()
					.mockResolvedValue({ outcome: "error" }),
			});
			const dependencies = createDependencies({
				createUseCases: () => mockUseCases,
				logger,
			});
			const handler = createWhatsAppWebhookHandler(dependencies);

			await handler({ request, runInBackground, defer });

			expect(logger.log).toHaveBeenCalledWith(
				"error",
				expect.objectContaining({
					event: "whatsapp.inbound.pending_log_failed",
				}),
			);
		});

		it("saves webhook log in background when pending log fails", async () => {
			const params = createValidPayloadParams();
			const body = paramsToUrlEncoded(params);
			const signature = generateTwilioSignature(
				authToken,
				baseWebhookUrl,
				params,
			);
			const request = createRequest(body, signature);

			const mockUseCases = createMockUseCases({
				createPendingWebhookLog: vi
					.fn()
					.mockResolvedValue({ outcome: "error" }),
			});
			const dependencies = createDependencies({
				createUseCases: () => mockUseCases,
			});
			const handler = createWhatsAppWebhookHandler(dependencies);

			await handler({ request, runInBackground, defer });

			for (const fn of deferredFns) {
				fn();
			}
			await Promise.all(backgroundFns.map((fn) => fn()));

			expect(mockUseCases.saveWebhookLog).toHaveBeenCalledWith(
				expect.objectContaining({
					status: "pending_log_failed",
				}),
			);
		});

		it("handles createPendingWebhookLog throwing exception", async () => {
			const params = createValidPayloadParams();
			const body = paramsToUrlEncoded(params);
			const signature = generateTwilioSignature(
				authToken,
				baseWebhookUrl,
				params,
			);
			const request = createRequest(body, signature);

			const logger = createMockLogger();
			const mockUseCases = createMockUseCases({
				createPendingWebhookLog: vi
					.fn()
					.mockRejectedValue(new Error("DB error")),
			});
			const dependencies = createDependencies({
				createUseCases: () => mockUseCases,
				logger,
			});
			const handler = createWhatsAppWebhookHandler(dependencies);

			const response = await handler({ request, runInBackground, defer });

			expect(response.status).toBe(200);
			expect(logger.log).toHaveBeenCalledWith(
				"error",
				expect.objectContaining({
					event: "whatsapp.inbound.pending_log_exception",
					error: "DB error",
				}),
			);
		});
	});

	describe("request validation errors", () => {
		it("returns 400 for empty request body", async () => {
			const request = createRequest("", "some-signature");

			const logger = createMockLogger();
			const dependencies = createDependencies({ logger });
			const handler = createWhatsAppWebhookHandler(dependencies);

			const response = await handler({ request, runInBackground, defer });

			expect(response.status).toBe(400);
			const text = await response.text();
			expect(text).toBe("Missing payload");
		});

		it("returns 403 for missing signature", async () => {
			const params = createValidPayloadParams();
			const body = paramsToUrlEncoded(params);
			const request = createRequest(body, null);

			const logger = createMockLogger();
			const dependencies = createDependencies({ logger });
			const handler = createWhatsAppWebhookHandler(dependencies);

			const response = await handler({ request, runInBackground, defer });

			expect(response.status).toBe(403);
		});

		it("returns 403 for missing signature without reading body", async () => {
			const params = createValidPayloadParams();
			const body = paramsToUrlEncoded(params);
			const request = createRequest(body, null);
			const textSpy = vi.spyOn(request, "text");

			const dependencies = createDependencies();
			const handler = createWhatsAppWebhookHandler(dependencies);

			const response = await handler({ request, runInBackground, defer });

			expect(response.status).toBe(403);
			expect(textSpy).not.toHaveBeenCalled();
		});

		it("returns 403 for invalid signature", async () => {
			const params = createValidPayloadParams();
			const body = paramsToUrlEncoded(params);
			const request = createRequest(body, "invalid-signature");

			const logger = createMockLogger();
			const dependencies = createDependencies({ logger });
			const handler = createWhatsAppWebhookHandler(dependencies);

			const response = await handler({ request, runInBackground, defer });

			expect(response.status).toBe(403);
		});

		it("returns 400 for invalid payload", async () => {
			const params = { foo: "bar" };
			const body = paramsToUrlEncoded(params);
			const signature = generateTwilioSignature(
				authToken,
				baseWebhookUrl,
				params,
			);
			const request = createRequest(body, signature);

			const logger = createMockLogger();
			const dependencies = createDependencies({ logger });
			const handler = createWhatsAppWebhookHandler(dependencies);

			const response = await handler({ request, runInBackground, defer });

			expect(response.status).toBe(400);
			const text = await response.text();
			expect(text).toBe("Invalid payload");
		});

		it("saves webhook log for invalid payload", async () => {
			const params = { foo: "bar" };
			const body = paramsToUrlEncoded(params);
			const signature = generateTwilioSignature(
				authToken,
				baseWebhookUrl,
				params,
			);
			const request = createRequest(body, signature);

			const mockUseCases = createMockUseCases();
			const dependencies = createDependencies({
				createUseCases: () => mockUseCases,
			});
			const handler = createWhatsAppWebhookHandler(dependencies);

			await handler({ request, runInBackground, defer });

			for (const fn of deferredFns) {
				fn();
			}
			await Promise.all(backgroundFns.map((fn) => fn()));

			expect(mockUseCases.saveWebhookLog).toHaveBeenCalledWith(
				expect.objectContaining({
					status: "invalid_payload",
				}),
			);
		});
	});

	describe("configuration errors", () => {
		it("returns 500 when createUseCases throws", async () => {
			const params = createValidPayloadParams();
			const body = paramsToUrlEncoded(params);
			const signature = generateTwilioSignature(
				authToken,
				baseWebhookUrl,
				params,
			);
			const request = createRequest(body, signature);

			const logger = createMockLogger();
			const dependencies = createDependencies({
				createUseCases: () => {
					throw new Error("Config missing");
				},
				logger,
			});
			const handler = createWhatsAppWebhookHandler(dependencies);

			const response = await handler({ request, runInBackground, defer });

			expect(response.status).toBe(500);
			const text = await response.text();
			expect(text).toBe("Server misconfigured");
		});

		it("logs config error when createUseCases throws", async () => {
			const params = createValidPayloadParams();
			const body = paramsToUrlEncoded(params);
			const signature = generateTwilioSignature(
				authToken,
				baseWebhookUrl,
				params,
			);
			const request = createRequest(body, signature);

			const logger = createMockLogger();
			const dependencies = createDependencies({
				createUseCases: () => {
					throw new Error("Config missing");
				},
				logger,
			});
			const handler = createWhatsAppWebhookHandler(dependencies);

			await handler({ request, runInBackground, defer });

			expect(logger.log).toHaveBeenCalledWith(
				"error",
				expect.objectContaining({
					event: "whatsapp.inbound.config_error",
					error: "Config missing",
				}),
			);
		});

		it("returns 500 when getTwilioConfig throws", async () => {
			const params = createValidPayloadParams();
			const body = paramsToUrlEncoded(params);
			const signature = generateTwilioSignature(
				authToken,
				baseWebhookUrl,
				params,
			);
			const request = createRequest(body, signature);

			const logger = createMockLogger();
			const dependencies = createDependencies({
				getTwilioConfig: () => {
					throw new Error("Twilio config missing");
				},
				logger,
			});
			const handler = createWhatsAppWebhookHandler(dependencies);
			const textSpy = vi.spyOn(request, "text");

			const response = await handler({ request, runInBackground, defer });

			expect(response.status).toBe(500);
			const text = await response.text();
			expect(text).toBe("Server misconfigured");
			expect(textSpy).not.toHaveBeenCalled();
		});
	});

	describe("webhook URL mismatch handling", () => {
		it("logs warning when request URL differs from configured URL", async () => {
			const params = createValidPayloadParams();
			const requestUrl = "https://other-domain.com/api/whatsapp";
			const body = paramsToUrlEncoded(params);
			const signature = generateTwilioSignature(
				authToken,
				baseWebhookUrl,
				params,
			);
			const request = createRequest(body, signature, requestUrl);

			const logger = createMockLogger();
			const dependencies = createDependencies({ logger });
			const handler = createWhatsAppWebhookHandler(dependencies);

			await handler({ request, runInBackground, defer });

			expect(logger.log).toHaveBeenCalledWith(
				"warn",
				expect.objectContaining({
					event: "whatsapp.inbound.webhook_url_mismatch",
				}),
			);
		});
	});

	describe("background processing errors", () => {
		it("logs error when handleWhatsAppWebhook throws", async () => {
			const params = createValidPayloadParams();
			const body = paramsToUrlEncoded(params);
			const signature = generateTwilioSignature(
				authToken,
				baseWebhookUrl,
				params,
			);
			const request = createRequest(body, signature);

			const logger = createMockLogger();
			const mockUseCases = createMockUseCases({
				handleWhatsAppWebhook: vi
					.fn()
					.mockRejectedValue(new Error("Processing failed")),
			});
			const dependencies = createDependencies({
				createUseCases: () => mockUseCases,
				logger,
			});
			const handler = createWhatsAppWebhookHandler(dependencies);

			await handler({ request, runInBackground, defer });

			for (const fn of deferredFns) {
				fn();
			}
			await Promise.all(backgroundFns.map((fn) => fn()));

			expect(logger.log).toHaveBeenCalledWith(
				"error",
				expect.objectContaining({
					event: "whatsapp.webhook_processing_failed",
					error: "Processing failed",
				}),
			);
		});

		it("logs error when saveWebhookLog throws during invalid payload handling", async () => {
			const params = { foo: "bar" };
			const body = paramsToUrlEncoded(params);
			const signature = generateTwilioSignature(
				authToken,
				baseWebhookUrl,
				params,
			);
			const request = createRequest(body, signature);

			const logger = createMockLogger();
			const mockUseCases = createMockUseCases({
				saveWebhookLog: vi.fn().mockRejectedValue(new Error("Save failed")),
			});
			const dependencies = createDependencies({
				createUseCases: () => mockUseCases,
				logger,
			});
			const handler = createWhatsAppWebhookHandler(dependencies);

			await handler({ request, runInBackground, defer });

			for (const fn of deferredFns) {
				fn();
			}
			await Promise.all(backgroundFns.map((fn) => fn()));

			expect(logger.log).toHaveBeenCalledWith(
				"error",
				expect.objectContaining({
					event: "whatsapp.webhook_log_failed",
					error: "Save failed",
				}),
			);
		});

		it("logs error when saveWebhookLog throws during pending log failure handling", async () => {
			const params = createValidPayloadParams();
			const body = paramsToUrlEncoded(params);
			const signature = generateTwilioSignature(
				authToken,
				baseWebhookUrl,
				params,
			);
			const request = createRequest(body, signature);

			const logger = createMockLogger();
			const mockUseCases = createMockUseCases({
				createPendingWebhookLog: vi
					.fn()
					.mockResolvedValue({ outcome: "error" }),
				saveWebhookLog: vi.fn().mockRejectedValue(new Error("Save failed")),
			});
			const dependencies = createDependencies({
				createUseCases: () => mockUseCases,
				logger,
			});
			const handler = createWhatsAppWebhookHandler(dependencies);

			await handler({ request, runInBackground, defer });

			for (const fn of deferredFns) {
				fn();
			}
			await Promise.all(backgroundFns.map((fn) => fn()));

			expect(logger.log).toHaveBeenCalledWith(
				"error",
				expect.objectContaining({
					event: "whatsapp.webhook_log_failed",
				}),
			);
		});
	});

	describe("non-Error exceptions", () => {
		it("handles non-Error thrown from createUseCases", async () => {
			const params = createValidPayloadParams();
			const body = paramsToUrlEncoded(params);
			const signature = generateTwilioSignature(
				authToken,
				baseWebhookUrl,
				params,
			);
			const request = createRequest(body, signature);

			const logger = createMockLogger();
			const dependencies = createDependencies({
				createUseCases: () => {
					throw "string error";
				},
				logger,
			});
			const handler = createWhatsAppWebhookHandler(dependencies);

			await handler({ request, runInBackground, defer });

			expect(logger.log).toHaveBeenCalledWith(
				"error",
				expect.objectContaining({
					error: "string error",
				}),
			);
		});

		it("handles non-Error thrown from getTwilioConfig", async () => {
			const params = createValidPayloadParams();
			const body = paramsToUrlEncoded(params);
			const signature = generateTwilioSignature(
				authToken,
				baseWebhookUrl,
				params,
			);
			const request = createRequest(body, signature);

			const logger = createMockLogger();
			const dependencies = createDependencies({
				getTwilioConfig: () => {
					throw "config string error";
				},
				logger,
			});
			const handler = createWhatsAppWebhookHandler(dependencies);

			await handler({ request, runInBackground, defer });

			expect(logger.log).toHaveBeenCalledWith(
				"error",
				expect.objectContaining({
					error: "config string error",
				}),
			);
		});

		it("handles non-Error thrown from createPendingWebhookLog", async () => {
			const params = createValidPayloadParams();
			const body = paramsToUrlEncoded(params);
			const signature = generateTwilioSignature(
				authToken,
				baseWebhookUrl,
				params,
			);
			const request = createRequest(body, signature);

			const logger = createMockLogger();
			const mockUseCases = createMockUseCases({
				createPendingWebhookLog: vi
					.fn()
					.mockRejectedValue("pending log string error"),
			});
			const dependencies = createDependencies({
				createUseCases: () => mockUseCases,
				logger,
			});
			const handler = createWhatsAppWebhookHandler(dependencies);

			await handler({ request, runInBackground, defer });

			expect(logger.log).toHaveBeenCalledWith(
				"error",
				expect.objectContaining({
					error: "pending log string error",
				}),
			);
		});

		it("handles non-Error thrown from handleWhatsAppWebhook", async () => {
			const params = createValidPayloadParams();
			const body = paramsToUrlEncoded(params);
			const signature = generateTwilioSignature(
				authToken,
				baseWebhookUrl,
				params,
			);
			const request = createRequest(body, signature);

			const logger = createMockLogger();
			const mockUseCases = createMockUseCases({
				handleWhatsAppWebhook: vi
					.fn()
					.mockRejectedValue("processing string error"),
			});
			const dependencies = createDependencies({
				createUseCases: () => mockUseCases,
				logger,
			});
			const handler = createWhatsAppWebhookHandler(dependencies);

			await handler({ request, runInBackground, defer });

			for (const fn of deferredFns) {
				fn();
			}
			await Promise.all(backgroundFns.map((fn) => fn()));

			expect(logger.log).toHaveBeenCalledWith(
				"error",
				expect.objectContaining({
					error: "processing string error",
				}),
			);
		});

		it("handles non-Error thrown from saveWebhookLog", async () => {
			const params = { foo: "bar" };
			const body = paramsToUrlEncoded(params);
			const signature = generateTwilioSignature(
				authToken,
				baseWebhookUrl,
				params,
			);
			const request = createRequest(body, signature);

			const logger = createMockLogger();
			const mockUseCases = createMockUseCases({
				saveWebhookLog: vi.fn().mockRejectedValue("save string error"),
			});
			const dependencies = createDependencies({
				createUseCases: () => mockUseCases,
				logger,
			});
			const handler = createWhatsAppWebhookHandler(dependencies);

			await handler({ request, runInBackground, defer });

			for (const fn of deferredFns) {
				fn();
			}
			await Promise.all(backgroundFns.map((fn) => fn()));

			expect(logger.log).toHaveBeenCalledWith(
				"error",
				expect.objectContaining({
					error: "save string error",
				}),
			);
		});
	});
});
