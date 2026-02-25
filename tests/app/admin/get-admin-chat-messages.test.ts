import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@/modules/chats/domain/message-types";
import { asChatId } from "@/modules/kernel/domain";

const mockGetAdminChatMessages = vi.fn();

vi.mock("@/app/composition/admin", async (importOriginal) => {
	const actual =
		await importOriginal<typeof import("@/app/composition/admin")>();
	return {
		...actual,
		getAdminUseCases: () => ({
			getAdminChatMessages: mockGetAdminChatMessages,
			assertPermission: vi.fn(),
		}),
	};
});

const mockWithAdminAction = vi.fn();
vi.mock("@/app/admin/actions/auth-utils", () => ({
	withAdminAction: (
		options: { permissionKey: string; fallbackError: string },
		action: () => Promise<unknown>,
	) => mockWithAdminAction(options, action),
}));

const mockConvertToUIMessages = vi.fn();
vi.mock("@/modules/chats", () => ({
	convertToUIMessages: (...args: unknown[]) => mockConvertToUIMessages(...args),
}));

describe("getAdminChatMessages server action", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	describe("sinceDate validation", () => {
		it("accepts undefined sinceDate", async () => {
			mockWithAdminAction.mockImplementation(async (_opts, action) => {
				const result = await action({
					userId: "mock-admin-id",
					email: "mock@example.com",
				});
				return { success: true, ...result };
			});
			mockGetAdminChatMessages.mockResolvedValue({ messages: [] });
			mockConvertToUIMessages.mockReturnValue([]);

			const { getAdminChatMessages } = await import(
				"@/app/admin/actions/chat/get-admin-chat-messages"
			);

			const result = await getAdminChatMessages(asChatId("chat-1"));

			expect(result.success).toBe(true);
		});

		it("accepts Date object for sinceDate", async () => {
			const testDate = new Date("2024-01-15T10:30:00Z");
			mockWithAdminAction.mockImplementation(async (_opts, action) => {
				const result = await action({
					userId: "mock-admin-id",
					email: "mock@example.com",
				});
				return { success: true, ...result };
			});
			mockGetAdminChatMessages.mockResolvedValue({ messages: [] });
			mockConvertToUIMessages.mockReturnValue([]);

			const { getAdminChatMessages } = await import(
				"@/app/admin/actions/chat/get-admin-chat-messages"
			);

			const result = await getAdminChatMessages(asChatId("chat-1"), testDate);

			expect(result.success).toBe(true);
			expect(mockGetAdminChatMessages).toHaveBeenCalledWith(
				expect.objectContaining({
					since: testDate,
				}),
			);
		});

		it("accepts ISO date string for sinceDate", async () => {
			const isoString = "2024-01-15T10:30:00Z";
			mockWithAdminAction.mockImplementation(async (_opts, action) => {
				const result = await action({
					userId: "mock-admin-id",
					email: "mock@example.com",
				});
				return { success: true, ...result };
			});
			mockGetAdminChatMessages.mockResolvedValue({ messages: [] });
			mockConvertToUIMessages.mockReturnValue([]);

			const { getAdminChatMessages } = await import(
				"@/app/admin/actions/chat/get-admin-chat-messages"
			);

			const result = await getAdminChatMessages(asChatId("chat-1"), isoString);

			expect(result.success).toBe(true);
			expect(mockGetAdminChatMessages).toHaveBeenCalledWith(
				expect.objectContaining({
					since: new Date(isoString),
				}),
			);
		});

		it("accepts date string without timezone for sinceDate", async () => {
			const dateString = "2024-01-15T10:30:00";
			mockWithAdminAction.mockImplementation(async (_opts, action) => {
				const result = await action({
					userId: "mock-admin-id",
					email: "mock@example.com",
				});
				return { success: true, ...result };
			});
			mockGetAdminChatMessages.mockResolvedValue({ messages: [] });
			mockConvertToUIMessages.mockReturnValue([]);

			const { getAdminChatMessages } = await import(
				"@/app/admin/actions/chat/get-admin-chat-messages"
			);

			const result = await getAdminChatMessages(asChatId("chat-1"), dateString);

			expect(result.success).toBe(true);
			expect(mockGetAdminChatMessages).toHaveBeenCalledWith(
				expect.objectContaining({
					since: new Date(dateString),
				}),
			);
		});

		it("rejects invalid date string", async () => {
			const { getAdminChatMessages } = await import(
				"@/app/admin/actions/chat/get-admin-chat-messages"
			);

			const result = await getAdminChatMessages(
				asChatId("chat-1"),
				"not-a-date",
			);

			expect(result.success).toBe(false);
			if (!result.success) {
				expect(result.error).toBe("Invalid sinceDate");
			}
			expect(mockWithAdminAction).not.toHaveBeenCalled();
		});

		it("rejects empty string", async () => {
			const { getAdminChatMessages } = await import(
				"@/app/admin/actions/chat/get-admin-chat-messages"
			);

			const result = await getAdminChatMessages(asChatId("chat-1"), "");

			expect(result.success).toBe(false);
			if (!result.success) {
				expect(result.error).toBe("Invalid sinceDate");
			}
			expect(mockWithAdminAction).not.toHaveBeenCalled();
		});
	});

	describe("use case integration", () => {
		it("returns converted messages on success", async () => {
			const rawMessages = [{ id: "msg-1", content: "Hello" }];
			const uiMessages: ChatMessage[] = [
				{
					id: "msg-1",
					role: "user",
					parts: [{ type: "text", text: "Hello" }],
					attachments: [],
					metadata: null,
					createdAt: new Date("2024-01-01"),
				},
			];
			mockWithAdminAction.mockImplementation(async (_opts, action) => {
				const result = await action({
					userId: "mock-admin-id",
					email: "mock@example.com",
				});
				return { success: true, ...result };
			});
			mockGetAdminChatMessages.mockResolvedValue({ messages: rawMessages });
			mockConvertToUIMessages.mockReturnValue(uiMessages);

			const { getAdminChatMessages } = await import(
				"@/app/admin/actions/chat/get-admin-chat-messages"
			);

			const result = await getAdminChatMessages(asChatId("chat-1"));

			expect(result.success).toBe(true);
			if (result.success) {
				expect(result.messages).toEqual(uiMessages);
			}
			expect(mockConvertToUIMessages).toHaveBeenCalledWith(rawMessages);
		});

		it("uses MESSAGES_READ permission key", async () => {
			mockWithAdminAction.mockResolvedValue({
				success: true,
				messages: [],
			});

			const { getAdminChatMessages } = await import(
				"@/app/admin/actions/chat/get-admin-chat-messages"
			);

			await getAdminChatMessages(asChatId("chat-1"));

			expect(mockWithAdminAction).toHaveBeenCalledWith(
				expect.objectContaining({
					permissionKey: "admin:messages:read",
					fallbackError: "Failed to get messages",
				}),
				expect.any(Function),
			);
		});
	});
});
