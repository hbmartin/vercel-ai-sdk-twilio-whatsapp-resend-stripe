import { beforeEach, describe, expect, it, vi } from "vitest";

const mockSendEmail = vi.fn();
const mockAssertAdminAuth = vi.fn();

vi.mock("@/app/composition/email", () => ({
	getEmailActionDeps: () => ({
		emailGateway: {
			sendEmail: mockSendEmail,
		},
		clock: {
			now: () => new Date(1000),
		},
	}),
}));

vi.mock("@/modules/email/server", async (importOriginal) => {
	const actual =
		await importOriginal<typeof import("@/modules/email/server")>();
	return {
		...actual,
		IntroductionEmailTemplate: () => null,
	};
});

vi.mock("@/app/admin/actions/auth-utils", () => ({
	assertAdminAuth: (...args: unknown[]) => mockAssertAdminAuth(...args),
}));

describe("sendIntroductionAction", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockAssertAdminAuth.mockResolvedValue({ authorized: true });
	});

	it("returns forbidden when not authorized", async () => {
		mockAssertAdminAuth.mockResolvedValue({ authorized: false });

		const { sendIntroductionAction } = await import(
			"@/app/admin/actions/email/send-introduction"
		);

		const formData = new FormData();
		formData.set("user1Email", "user1@example.com");
		formData.set("user1Name", "User One");
		formData.set("user2Email", "user2@example.com");
		formData.set("user2Name", "User Two");

		const result = await sendIntroductionAction({ status: "idle" }, formData);

		expect(result.status).toBe("forbidden");
		expect(mockSendEmail).not.toHaveBeenCalled();
	}, 10_000);

	it("requires INTRODUCTIONS_WRITE permission", async () => {
		mockAssertAdminAuth.mockResolvedValue({ authorized: true });
		mockSendEmail.mockResolvedValue({ id: "email-123" });

		const { sendIntroductionAction } = await import(
			"@/app/admin/actions/email/send-introduction"
		);

		const formData = new FormData();
		formData.set("user1Email", "user1@example.com");
		formData.set("user1Name", "User One");
		formData.set("user2Email", "user2@example.com");
		formData.set("user2Name", "User Two");

		await sendIntroductionAction({ status: "idle" }, formData);

		expect(mockAssertAdminAuth).toHaveBeenCalledWith(
			"admin:introductions:write",
		);
	});

	it("sends introduction emails to both users", async () => {
		mockSendEmail.mockResolvedValue({ id: "email-123" });

		const { sendIntroductionAction } = await import(
			"@/app/admin/actions/email/send-introduction"
		);

		const formData = new FormData();
		formData.set("user1Email", "user1@example.com");
		formData.set("user1Name", "User One");
		formData.set("user2Email", "user2@example.com");
		formData.set("user2Name", "User Two");

		const result = await sendIntroductionAction({ status: "idle" }, formData);

		expect(result.status).toBe("success");
		expect(mockSendEmail).toHaveBeenCalledTimes(2);
		expect(mockSendEmail).toHaveBeenCalledWith(
			expect.objectContaining({
				to: "user1@example.com",
				subject: "Introduction: Meet User Two",
			}),
		);
		expect(mockSendEmail).toHaveBeenCalledWith(
			expect.objectContaining({
				to: "user2@example.com",
				subject: "Introduction: Meet User One",
			}),
		);
	});

	it("returns same_user when trying to introduce user to themselves", async () => {
		const { sendIntroductionAction } = await import(
			"@/app/admin/actions/email/send-introduction"
		);

		const formData = new FormData();
		formData.set("user1Email", "same@example.com");
		formData.set("user1Name", "Same User");
		formData.set("user2Email", "same@example.com");
		formData.set("user2Name", "Same User");

		const result = await sendIntroductionAction({ status: "idle" }, formData);

		expect(result.status).toBe("same_user");
		expect(mockSendEmail).not.toHaveBeenCalled();
	});

	it("returns invalid_data for missing required fields", async () => {
		const { sendIntroductionAction } = await import(
			"@/app/admin/actions/email/send-introduction"
		);

		const formData = new FormData();
		formData.set("user1Email", "user1@example.com");
		// Missing other fields

		const result = await sendIntroductionAction({ status: "idle" }, formData);

		expect(result.status).toBe("invalid_data");
		expect(mockSendEmail).not.toHaveBeenCalled();
	});

	it("returns invalid_data for invalid email format", async () => {
		const { sendIntroductionAction } = await import(
			"@/app/admin/actions/email/send-introduction"
		);

		const formData = new FormData();
		formData.set("user1Email", "not-an-email");
		formData.set("user1Name", "User One");
		formData.set("user2Email", "user2@example.com");
		formData.set("user2Name", "User Two");

		const result = await sendIntroductionAction({ status: "idle" }, formData);

		expect(result.status).toBe("invalid_data");
		expect(mockSendEmail).not.toHaveBeenCalled();
	});

	it("returns not_configured when email is not configured", async () => {
		const { EmailNotConfiguredError } = await import("@/modules/email/domain");
		mockSendEmail.mockRejectedValue(new EmailNotConfiguredError());

		const { sendIntroductionAction } = await import(
			"@/app/admin/actions/email/send-introduction"
		);

		const formData = new FormData();
		formData.set("user1Email", "user1@example.com");
		formData.set("user1Name", "User One");
		formData.set("user2Email", "user2@example.com");
		formData.set("user2Name", "User Two");

		const result = await sendIntroductionAction({ status: "idle" }, formData);

		expect(result.status).toBe("not_configured");
	});

	it("returns send_failed when email sending fails", async () => {
		const { EmailSendFailedError } = await import("@/modules/email/domain");
		mockSendEmail.mockRejectedValue(
			new EmailSendFailedError({
				to: "user1@example.com",
				reason: "Failed to send",
			}),
		);

		const { sendIntroductionAction } = await import(
			"@/app/admin/actions/email/send-introduction"
		);

		const formData = new FormData();
		formData.set("user1Email", "user1@example.com");
		formData.set("user1Name", "User One");
		formData.set("user2Email", "user2@example.com");
		formData.set("user2Name", "User Two");

		const result = await sendIntroductionAction({ status: "idle" }, formData);

		expect(result.status).toBe("send_failed");
	});

	it("returns failed for unexpected errors", async () => {
		mockSendEmail.mockRejectedValue(new Error("Unexpected error"));

		const { sendIntroductionAction } = await import(
			"@/app/admin/actions/email/send-introduction"
		);

		const formData = new FormData();
		formData.set("user1Email", "user1@example.com");
		formData.set("user1Name", "User One");
		formData.set("user2Email", "user2@example.com");
		formData.set("user2Name", "User Two");

		const result = await sendIntroductionAction({ status: "idle" }, formData);

		expect(result.status).toBe("failed");
	});

	it("returns partial_send_failure when one email succeeds and the other fails", async () => {
		// First call succeeds, second call fails
		mockSendEmail
			.mockResolvedValueOnce({ id: "email-123" })
			.mockRejectedValueOnce(new Error("Network error"));

		const { sendIntroductionAction } = await import(
			"@/app/admin/actions/email/send-introduction"
		);

		const formData = new FormData();
		formData.set("user1Email", "user1@example.com");
		formData.set("user1Name", "User One");
		formData.set("user2Email", "user2@example.com");
		formData.set("user2Name", "User Two");

		const result = await sendIntroductionAction({ status: "idle" }, formData);

		expect(result.status).toBe("partial_send_failure");
		expect(mockSendEmail).toHaveBeenCalledTimes(2);
	});

	it("returns partial_send_failure when second email succeeds but first fails", async () => {
		// First call fails, second call succeeds
		mockSendEmail
			.mockRejectedValueOnce(new Error("Network error"))
			.mockResolvedValueOnce({ id: "email-456" });

		const { sendIntroductionAction } = await import(
			"@/app/admin/actions/email/send-introduction"
		);

		const formData = new FormData();
		formData.set("user1Email", "user1@example.com");
		formData.set("user1Name", "User One");
		formData.set("user2Email", "user2@example.com");
		formData.set("user2Name", "User Two");

		const result = await sendIntroductionAction({ status: "idle" }, formData);

		expect(result.status).toBe("partial_send_failure");
		expect(mockSendEmail).toHaveBeenCalledTimes(2);
	});

	it("includes timestamp in all responses", async () => {
		mockSendEmail.mockResolvedValue({ id: "email-123" });

		const { sendIntroductionAction } = await import(
			"@/app/admin/actions/email/send-introduction"
		);

		const formData = new FormData();
		formData.set("user1Email", "user1@example.com");
		formData.set("user1Name", "User One");
		formData.set("user2Email", "user2@example.com");
		formData.set("user2Name", "User Two");

		const result = await sendIntroductionAction({ status: "idle" }, formData);

		expect(result.timestamp).toBe(1000);
	});
});
