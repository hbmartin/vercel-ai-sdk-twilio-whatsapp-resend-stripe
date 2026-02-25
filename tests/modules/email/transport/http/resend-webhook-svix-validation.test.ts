import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Logger } from "@/modules/kernel/observability";

const { MockWebhook, webhookConstructorMock, webhookVerifyMock } = vi.hoisted(
	() => {
		const webhookVerifyMock = vi.fn();
		const webhookConstructorMock = vi.fn();

		class MockWebhook {
			constructor(secret: string) {
				webhookConstructorMock(secret);
			}

			verify(payload: string, headers: unknown): unknown {
				return webhookVerifyMock(payload, headers);
			}
		}

		return { MockWebhook, webhookConstructorMock, webhookVerifyMock };
	},
);

vi.mock("svix", () => ({
	Webhook: MockWebhook,
}));

import {
	createSvixWebhookVerifier,
	type ResendWebhookVerifier,
	readSvixHeaders,
	verifySvixSignature,
} from "@/modules/email/transport/http/resend-webhook-svix-validation";

function createLoggerStub(): Logger {
	return {
		debug: vi.fn(),
		info: vi.fn(),
		warn: vi.fn(),
		error: vi.fn(),
	};
}

function createValidHeaders(): Headers {
	return new Headers({
		"svix-id": "msg_123",
		"svix-timestamp": "1739145600",
		"svix-signature": "v1,test",
	});
}

describe("resend-webhook-svix-validation", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("returns svix headers when all signature headers are present", () => {
		const result = readSvixHeaders(createValidHeaders());

		expect(result).toEqual({
			"svix-id": "msg_123",
			"svix-signature": "v1,test",
			"svix-timestamp": "1739145600",
		});
	});

	it("returns undefined when any svix signature header is missing", () => {
		const missingSignatureHeaders = new Headers({
			"svix-id": "msg_123",
			"svix-timestamp": "1739145600",
		});

		expect(readSvixHeaders(missingSignatureHeaders)).toBeUndefined();
	});

	it("returns 401 when signature headers are missing", () => {
		const logger = createLoggerStub();
		const verifier: ResendWebhookVerifier = {
			verify: vi.fn(),
		};

		const result = verifySvixSignature({
			rawBody: "{}",
			headers: new Headers(),
			verifier,
			logger,
		});

		expect(result).toBeInstanceOf(Response);
		if (!(result instanceof Response)) {
			throw new Error("Expected a response");
		}
		expect(result.status).toBe(401);
		expect(verifier.verify).not.toHaveBeenCalled();
		expect(logger.warn).toHaveBeenCalledWith({
			event: "email.resend_webhook.signature_headers_missing",
		});
	});

	it("returns verified payload when signature verification succeeds", () => {
		const logger = createLoggerStub();
		const verifiedPayload = {
			type: "email.delivered",
			data: { email_id: "re_123" },
		};
		const verifier: ResendWebhookVerifier = {
			verify: vi.fn().mockReturnValue(verifiedPayload),
		};

		const result = verifySvixSignature({
			rawBody: '{"type":"email.delivered"}',
			headers: createValidHeaders(),
			verifier,
			logger,
		});

		expect(result).toEqual(verifiedPayload);
		expect(verifier.verify).toHaveBeenCalledWith('{"type":"email.delivered"}', {
			"svix-id": "msg_123",
			"svix-signature": "v1,test",
			"svix-timestamp": "1739145600",
		});
		expect(logger.info).toHaveBeenCalledWith({
			event: "email.resend_webhook.signature_verification_success",
		});
	});

	it("returns 401 when verifier throws", () => {
		const logger = createLoggerStub();
		const verifier: ResendWebhookVerifier = {
			verify: vi.fn().mockImplementation(() => {
				throw new Error("invalid signature");
			}),
		};

		const result = verifySvixSignature({
			rawBody: "{}",
			headers: createValidHeaders(),
			verifier,
			logger,
		});

		expect(result).toBeInstanceOf(Response);
		if (!(result instanceof Response)) {
			throw new Error("Expected a response");
		}
		expect(result.status).toBe(401);
		expect(logger.warn).toHaveBeenCalledWith({
			event: "email.resend_webhook.signature_verification_failed",
			error: "invalid signature",
		});
	});

	it("creates a verifier that delegates to the svix sdk", () => {
		webhookVerifyMock.mockReturnValueOnce({
			type: "email.sent",
			data: { email_id: "re_123" },
		});
		const verifier = createSvixWebhookVerifier("whsec_123");

		const result = verifier.verify("{}", {
			"svix-id": "msg_1",
			"svix-signature": "v1,abc",
			"svix-timestamp": "1739145600",
		});

		expect(webhookConstructorMock).toHaveBeenCalledWith("whsec_123");
		expect(webhookVerifyMock).toHaveBeenCalledWith("{}", {
			"svix-id": "msg_1",
			"svix-signature": "v1,abc",
			"svix-timestamp": "1739145600",
		});
		expect(result).toEqual({
			type: "email.sent",
			data: { email_id: "re_123" },
		});
	});
});
