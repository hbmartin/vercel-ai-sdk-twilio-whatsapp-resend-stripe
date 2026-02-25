import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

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

vi.mock("@/app/admin/actions/auth-utils", () => ({
	assertAdminAuth: (...args: unknown[]) => mockAssertAdminAuth(...args),
}));

describe("withEmailAction", () => {
	const testSchema = z.object({
		email: z.string().email(),
		name: z.string().min(1),
	});

	beforeEach(() => {
		vi.clearAllMocks();
		mockAssertAdminAuth.mockResolvedValue({ authorized: true });
	});

	it("returns forbidden when not authorized", async () => {
		mockAssertAdminAuth.mockResolvedValue({ authorized: false });

		const { withEmailAction } = await import(
			"@/app/admin/actions/utilities/with-email-action"
		);

		const action = withEmailAction({
			permissionKey: "admin:users:write",
			schema: testSchema,
			formFields: ["email", "name"] as const,
			handler: async () => ({ success: true }),
		});

		const formData = new FormData();
		formData.set("email", "test@example.com");
		formData.set("name", "Test");

		const result = await action({ status: "idle" }, formData);

		expect(result.status).toBe("forbidden");
		expect(result.timestamp).toBe(1000);
	});

	it("calls handler with parsed data and deps", async () => {
		const handlerMock = vi.fn().mockResolvedValue({ success: true });

		const { withEmailAction } = await import(
			"@/app/admin/actions/utilities/with-email-action"
		);

		const action = withEmailAction({
			permissionKey: "admin:users:write",
			schema: testSchema,
			formFields: ["email", "name"] as const,
			handler: handlerMock,
		});

		const formData = new FormData();
		formData.set("email", "test@example.com");
		formData.set("name", "Test User");

		await action({ status: "idle" }, formData);

		expect(handlerMock).toHaveBeenCalledWith({
			data: { email: "test@example.com", name: "Test User" },
			deps: expect.objectContaining({
				emailGateway: expect.objectContaining({
					sendEmail: expect.any(Function),
				}),
				clock: expect.objectContaining({ now: expect.any(Function) }),
			}),
		});
	});

	it("returns success when handler succeeds", async () => {
		const { withEmailAction } = await import(
			"@/app/admin/actions/utilities/with-email-action"
		);

		const action = withEmailAction({
			permissionKey: "admin:users:write",
			schema: testSchema,
			formFields: ["email", "name"] as const,
			handler: async () => ({ success: true }),
		});

		const formData = new FormData();
		formData.set("email", "test@example.com");
		formData.set("name", "Test");

		const result = await action({ status: "idle" }, formData);

		expect(result.status).toBe("success");
		expect(result.timestamp).toBe(1000);
	});

	it("returns custom status when handler returns failure", async () => {
		const { withEmailAction } = await import(
			"@/app/admin/actions/utilities/with-email-action"
		);

		const action = withEmailAction<typeof testSchema, "custom_error">({
			permissionKey: "admin:users:write",
			schema: testSchema,
			formFields: ["email", "name"] as const,
			handler: async () => ({ success: false, status: "custom_error" }),
		});

		const formData = new FormData();
		formData.set("email", "test@example.com");
		formData.set("name", "Test");

		const result = await action({ status: "idle" }, formData);

		expect(result.status).toBe("custom_error");
		expect(result.timestamp).toBe(1000);
	});

	it("returns invalid_data for schema validation errors", async () => {
		const { withEmailAction } = await import(
			"@/app/admin/actions/utilities/with-email-action"
		);

		const action = withEmailAction({
			permissionKey: "admin:users:write",
			schema: testSchema,
			formFields: ["email", "name"] as const,
			handler: async () => ({ success: true }),
		});

		const formData = new FormData();
		formData.set("email", "not-an-email");
		formData.set("name", "Test");

		const result = await action({ status: "idle" }, formData);

		expect(result.status).toBe("invalid_data");
		expect(result.timestamp).toBe(1000);
	});

	it("returns not_configured when email is not configured", async () => {
		const { EmailNotConfiguredError } = await import("@/modules/email/domain");
		const { withEmailAction } = await import(
			"@/app/admin/actions/utilities/with-email-action"
		);

		const action = withEmailAction({
			permissionKey: "admin:users:write",
			schema: testSchema,
			formFields: ["email", "name"] as const,
			handler: async () => {
				throw new EmailNotConfiguredError();
			},
		});

		const formData = new FormData();
		formData.set("email", "test@example.com");
		formData.set("name", "Test");

		const result = await action({ status: "idle" }, formData);

		expect(result.status).toBe("not_configured");
	});

	it("returns send_failed when email send fails", async () => {
		const { EmailSendFailedError } = await import("@/modules/email/domain");
		const { withEmailAction } = await import(
			"@/app/admin/actions/utilities/with-email-action"
		);

		const action = withEmailAction({
			permissionKey: "admin:users:write",
			schema: testSchema,
			formFields: ["email", "name"] as const,
			handler: async () => {
				throw new EmailSendFailedError({
					to: "test@example.com",
					reason: "Send failed",
				});
			},
		});

		const formData = new FormData();
		formData.set("email", "test@example.com");
		formData.set("name", "Test");

		const result = await action({ status: "idle" }, formData);

		expect(result.status).toBe("send_failed");
	});

	it("returns failed for unexpected errors", async () => {
		const { withEmailAction } = await import(
			"@/app/admin/actions/utilities/with-email-action"
		);

		const action = withEmailAction({
			permissionKey: "admin:users:write",
			schema: testSchema,
			formFields: ["email", "name"] as const,
			handler: async () => {
				throw new Error("Unexpected error");
			},
		});

		const formData = new FormData();
		formData.set("email", "test@example.com");
		formData.set("name", "Test");

		const result = await action({ status: "idle" }, formData);

		expect(result.status).toBe("failed");
	});

	it("checks permission with correct key", async () => {
		const { withEmailAction } = await import(
			"@/app/admin/actions/utilities/with-email-action"
		);

		const action = withEmailAction({
			permissionKey: "admin:introductions:write",
			schema: testSchema,
			formFields: ["email", "name"] as const,
			handler: async () => ({ success: true }),
		});

		const formData = new FormData();
		formData.set("email", "test@example.com");
		formData.set("name", "Test");

		await action({ status: "idle" }, formData);

		expect(mockAssertAdminAuth).toHaveBeenCalledWith(
			"admin:introductions:write",
		);
	});

	it("only extracts specified form fields", async () => {
		const handlerMock = vi.fn().mockResolvedValue({ success: true });

		const { withEmailAction } = await import(
			"@/app/admin/actions/utilities/with-email-action"
		);

		const action = withEmailAction({
			permissionKey: "admin:users:write",
			schema: testSchema,
			formFields: ["email", "name"] as const,
			handler: handlerMock,
		});

		const formData = new FormData();
		formData.set("email", "test@example.com");
		formData.set("name", "Test");
		formData.set("extraField", "should be ignored");

		await action({ status: "idle" }, formData);

		expect(handlerMock).toHaveBeenCalledWith({
			data: { email: "test@example.com", name: "Test" },
			deps: expect.anything(),
		});
	});

	it("accepts custom deps for testing", async () => {
		const customClock = { now: () => new Date(9999) };
		const customEmailGateway = { sendEmail: vi.fn() };
		const handlerMock = vi.fn().mockResolvedValue({ success: true });

		const { withEmailAction } = await import(
			"@/app/admin/actions/utilities/with-email-action"
		);

		const action = withEmailAction(
			{
				permissionKey: "admin:users:write",
				schema: testSchema,
				formFields: ["email", "name"] as const,
				handler: handlerMock,
			},
			{ clock: customClock, emailGateway: customEmailGateway },
		);

		const formData = new FormData();
		formData.set("email", "test@example.com");
		formData.set("name", "Test");

		const result = await action({ status: "idle" }, formData);

		expect(result.timestamp).toBe(9999);
		expect(handlerMock).toHaveBeenCalledWith({
			data: expect.anything(),
			deps: { clock: customClock, emailGateway: customEmailGateway },
		});
	});
});
