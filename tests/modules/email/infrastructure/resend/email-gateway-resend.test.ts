import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EmailStatusRepository } from "@/modules/email/application/ports/email-status-repository";
import type { ResendConfig } from "@/modules/email/config";
import type { Clock } from "@/modules/kernel/application/ports/clock";

const mockSend = vi.fn();

vi.mock("resend", () => ({
	Resend: class MockResend {
		emails = {
			send: mockSend,
		};
	},
}));

const mockConfig: ResendConfig = {
	apiKey: "test-api-key",
	fromEmail: "test@example.com",
};

function createStatusRepositoryStub(): EmailStatusRepository {
	return {
		recordSendAttempt: vi.fn(),
		upsertStatusByExternalId: vi.fn(),
		listRecent: vi.fn(),
		countByStatus: vi.fn(),
	};
}

function createClockStub(): Clock {
	return { now: () => new Date("2025-01-01T00:00:00Z") };
}

describe("email-gateway-resend", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("records success status when resend send succeeds", async () => {
		mockSend.mockResolvedValueOnce({ data: { id: "email-123" }, error: null });
		const statusRepository = createStatusRepositoryStub();

		const { createEmailGatewayResend } = await import(
			"@/modules/email/infrastructure/resend/email-gateway-resend"
		);
		const gateway = createEmailGatewayResend(mockConfig, {
			emailStatusRepository: statusRepository,
			clock: createClockStub(),
		});

		const result = await gateway.sendEmail({
			to: "recipient@example.com",
			subject: "Test Subject",
			react: createElement("div", null, "Test"),
		});

		expect(result.id).toBe("email-123");
		expect(statusRepository.recordSendAttempt).toHaveBeenCalledWith(
			expect.objectContaining({
				externalId: "email-123",
				status: "sent",
			}),
		);
	});

	it("records failed status without external id when resend returns error", async () => {
		mockSend.mockResolvedValueOnce({
			data: null,
			error: { message: "Invalid recipient" },
		});
		const statusRepository = createStatusRepositoryStub();

		const { createEmailGatewayResend } = await import(
			"@/modules/email/infrastructure/resend/email-gateway-resend"
		);
		const gateway = createEmailGatewayResend(mockConfig, {
			emailStatusRepository: statusRepository,
			clock: createClockStub(),
		});

		await expect(
			gateway.sendEmail({
				to: "invalid@example.com",
				subject: "Test",
				react: createElement("div", null, "Test"),
			}),
		).rejects.toMatchObject({
			code: "email:send_failed",
			name: "EmailSendFailedError",
		});

		expect(statusRepository.recordSendAttempt).toHaveBeenCalledWith(
			expect.objectContaining({
				externalId: undefined,
				status: "failed",
			}),
		);
	});

	it("does not fail send when status tracking write fails", async () => {
		mockSend.mockResolvedValueOnce({ data: { id: "email-999" }, error: null });
		const statusRepository = createStatusRepositoryStub();
		vi.mocked(statusRepository.recordSendAttempt).mockRejectedValueOnce(
			"db write failed",
		);

		const { createEmailGatewayResend } = await import(
			"@/modules/email/infrastructure/resend/email-gateway-resend"
		);
		const gateway = createEmailGatewayResend(mockConfig, {
			emailStatusRepository: statusRepository,
			clock: createClockStub(),
		});

		const result = await gateway.sendEmail({
			to: "recipient@example.com",
			subject: "Success despite tracking failure",
			react: createElement("div", null, "Test"),
		});

		expect(result).toEqual({ id: "email-999" });
	});

	it("preserves send failure semantics on rejected provider call", async () => {
		mockSend.mockRejectedValueOnce(new Error("Network error"));
		const statusRepository = createStatusRepositoryStub();

		const { createEmailGatewayResend } = await import(
			"@/modules/email/infrastructure/resend/email-gateway-resend"
		);
		const gateway = createEmailGatewayResend(mockConfig, {
			emailStatusRepository: statusRepository,
			clock: createClockStub(),
		});

		await expect(
			gateway.sendEmail({
				to: "test@example.com",
				subject: "Test",
				react: createElement("div", null, "Test"),
			}),
		).rejects.toMatchObject({
			code: "email:send_failed",
			name: "EmailSendFailedError",
		});
	});

	it("passes optional from and replyTo through to provider", async () => {
		mockSend.mockResolvedValueOnce({ data: { id: "email-789" }, error: null });
		const statusRepository = createStatusRepositoryStub();

		const { createEmailGatewayResend } = await import(
			"@/modules/email/infrastructure/resend/email-gateway-resend"
		);
		const gateway = createEmailGatewayResend(mockConfig, {
			emailStatusRepository: statusRepository,
			clock: createClockStub(),
		});

		await gateway.sendEmail({
			to: "recipient@example.com",
			from: "sender@example.com",
			replyTo: ["other@example.com", "sender@example.com"],
			subject: "Intro",
			react: createElement("div", null, "Test"),
		});

		expect(mockSend).toHaveBeenCalledWith(
			expect.objectContaining({
				from: "sender@example.com",
				replyTo: expect.arrayContaining([
					"sender@example.com",
					"other@example.com",
				]),
			}),
		);
	});
});
