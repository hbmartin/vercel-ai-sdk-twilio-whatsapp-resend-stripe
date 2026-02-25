import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EmailStatusRepository } from "@/modules/email/application/ports/email-status-repository";
import {
	createResendWebhookHandler,
	type ResendWebhookVerifier,
} from "@/modules/email/transport/http/resend-webhook-handler";
import type { Logger } from "@/modules/kernel/observability";

function createEmailStatusRepositoryStub(): EmailStatusRepository {
	return {
		recordSendAttempt: vi.fn(),
		upsertStatusByExternalId: vi.fn().mockResolvedValue({
			id: "row-1",
			externalId: "re_123",
			status: "delivered",
			metadata: { example: true },
			createdAt: new Date("2026-02-10T00:00:00Z"),
			lastUpdatedAt: new Date("2026-02-10T00:00:00Z"),
		}),
		listRecent: vi.fn(),
		countByStatus: vi.fn(),
	};
}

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

describe("createResendWebhookHandler", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("verifies signature with raw body and stores status + metadata", async () => {
		const repository = createEmailStatusRepositoryStub();
		const logger = createLoggerStub();
		const verifier: ResendWebhookVerifier = {
			verify: vi.fn().mockReturnValue({
				type: "email.delivery_delayed",
				data: {
					email_id: "re_123",
					reason: "Mailbox full",
				},
			}),
		};
		const handler = createResendWebhookHandler({
			emailStatusRepository: repository,
			webhookSecret: "whsec_test",
			verifier,
			logger,
		});

		const rawBody = '{\n  "type": "email.delivery_delayed"\n}';
		const response = await handler({
			rawBody,
			headers: createValidHeaders(),
		});

		expect(response.status).toBe(200);
		expect(verifier.verify).toHaveBeenCalledWith(rawBody, {
			"svix-id": "msg_123",
			"svix-signature": "v1,test",
			"svix-timestamp": "1739145600",
		});
		expect(repository.upsertStatusByExternalId).toHaveBeenCalledWith({
			externalId: "re_123",
			status: "delivery_delayed",
			metadata: {
				email_id: "re_123",
				reason: "Mailbox full",
			},
		});
	});

	it("returns 503 when webhook secret is missing", async () => {
		const repository = createEmailStatusRepositoryStub();
		const verifier: ResendWebhookVerifier = {
			verify: vi.fn(),
		};
		const handler = createResendWebhookHandler({
			emailStatusRepository: repository,
			verifier,
		});

		const response = await handler({
			rawBody: "{}",
			headers: createValidHeaders(),
		});

		expect(response.status).toBe(503);
		expect(verifier.verify).not.toHaveBeenCalled();
		expect(repository.upsertStatusByExternalId).not.toHaveBeenCalled();
	});

	it("returns 401 when svix signature headers are missing", async () => {
		const repository = createEmailStatusRepositoryStub();
		const verifier: ResendWebhookVerifier = {
			verify: vi.fn(),
		};
		const handler = createResendWebhookHandler({
			emailStatusRepository: repository,
			webhookSecret: "whsec_test",
			verifier,
		});

		const response = await handler({
			rawBody: "{}",
			headers: new Headers(),
		});

		expect(response.status).toBe(401);
		expect(verifier.verify).not.toHaveBeenCalled();
		expect(repository.upsertStatusByExternalId).not.toHaveBeenCalled();
	});

	it("returns 401 when signature verification fails", async () => {
		const repository = createEmailStatusRepositoryStub();
		const verifier: ResendWebhookVerifier = {
			verify: vi.fn().mockImplementation(() => {
				throw new Error("invalid signature");
			}),
		};
		const handler = createResendWebhookHandler({
			emailStatusRepository: repository,
			webhookSecret: "whsec_test",
			verifier,
		});

		const response = await handler({
			rawBody: "{}",
			headers: createValidHeaders(),
		});

		expect(response.status).toBe(401);
		expect(repository.upsertStatusByExternalId).not.toHaveBeenCalled();
	});

	it("returns 200 and skips unsupported event types", async () => {
		const repository = createEmailStatusRepositoryStub();
		const verifier: ResendWebhookVerifier = {
			verify: vi.fn().mockReturnValue({
				type: "contact.created",
				data: {
					id: "re_123",
				},
			}),
		};
		const handler = createResendWebhookHandler({
			emailStatusRepository: repository,
			webhookSecret: "whsec_test",
			verifier,
		});

		const response = await handler({
			rawBody: "{}",
			headers: createValidHeaders(),
		});

		expect(response.status).toBe(200);
		expect(repository.upsertStatusByExternalId).not.toHaveBeenCalled();
	});

	it("returns 400 when event data does not include an external email id", async () => {
		const repository = createEmailStatusRepositoryStub();
		const verifier: ResendWebhookVerifier = {
			verify: vi.fn().mockReturnValue({
				type: "email.sent",
				data: {
					subject: "Missing id",
				},
			}),
		};
		const handler = createResendWebhookHandler({
			emailStatusRepository: repository,
			webhookSecret: "whsec_test",
			verifier,
		});

		const response = await handler({
			rawBody: "{}",
			headers: createValidHeaders(),
		});

		expect(response.status).toBe(400);
		expect(repository.upsertStatusByExternalId).not.toHaveBeenCalled();
	});

	it("returns 503 when persistence fails", async () => {
		const repository = createEmailStatusRepositoryStub();
		vi.mocked(repository.upsertStatusByExternalId).mockRejectedValueOnce(
			new Error("db unavailable"),
		);
		const verifier: ResendWebhookVerifier = {
			verify: vi.fn().mockReturnValue({
				type: "email.delivered",
				data: {
					email_id: "re_123",
				},
			}),
		};
		const handler = createResendWebhookHandler({
			emailStatusRepository: repository,
			webhookSecret: "whsec_test",
			verifier,
		});

		const response = await handler({
			rawBody: "{}",
			headers: createValidHeaders(),
		});

		expect(response.status).toBe(503);
		expect(repository.upsertStatusByExternalId).toHaveBeenCalledWith({
			externalId: "re_123",
			status: "delivered",
			metadata: { email_id: "re_123" },
		});
	});
});
