import { beforeEach, describe, expect, it, vi } from "vitest";

// Mock Sentry
const mockSetTag = vi.fn();
const mockSetExtra = vi.fn();
const mockCaptureException = vi.fn();
const mockCaptureMessage = vi.fn();
const mockWithScope = vi.fn((callback: (scope: unknown) => void) => {
	callback({
		setTag: mockSetTag,
		setExtra: mockSetExtra,
	});
});

vi.mock("@sentry/nextjs", () => ({
	withScope: (callback: (scope: unknown) => void) => mockWithScope(callback),
	captureException: (e: unknown) => mockCaptureException(e),
	captureMessage: (msg: string, level: string) =>
		mockCaptureMessage(msg, level),
}));

import {
	captureToSentry,
	setSentryScopeExtras,
	setSentryScopeTags,
} from "@/modules/kernel/observability/sentry-capture";

describe("modules/kernel/observability/sentry-capture", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	describe("setSentryScopeTags", () => {
		it("sets service and event tags", () => {
			const scope = { setTag: mockSetTag } as unknown as Parameters<
				typeof setSentryScopeTags
			>[0];

			setSentryScopeTags(scope, { service: "test" }, { event: "test.event" });

			expect(mockSetTag).toHaveBeenCalledWith("service", "test");
			expect(mockSetTag).toHaveBeenCalledWith("event", "test.event");
		});

		it("sets requestId tag when provided", () => {
			const scope = { setTag: mockSetTag } as unknown as Parameters<
				typeof setSentryScopeTags
			>[0];

			setSentryScopeTags(
				scope,
				{ service: "test", requestId: "req-123" },
				{ event: "test.event" },
			);

			expect(mockSetTag).toHaveBeenCalledWith("request_id", "req-123");
		});

		it("sets traceId tag when provided", () => {
			const scope = { setTag: mockSetTag } as unknown as Parameters<
				typeof setSentryScopeTags
			>[0];

			setSentryScopeTags(
				scope,
				{ service: "test", traceId: "trace-123" },
				{ event: "test.event" },
			);

			expect(mockSetTag).toHaveBeenCalledWith("trace_id", "trace-123");
		});

		it("sets userId tag when provided", () => {
			const scope = { setTag: mockSetTag } as unknown as Parameters<
				typeof setSentryScopeTags
			>[0];

			setSentryScopeTags(
				scope,
				{ service: "test", userId: "user-123" },
				{ event: "test.event" },
			);

			expect(mockSetTag).toHaveBeenCalledWith("user_id", "user-123");
		});

		it("sets chatId tag when provided", () => {
			const scope = { setTag: mockSetTag } as unknown as Parameters<
				typeof setSentryScopeTags
			>[0];

			setSentryScopeTags(
				scope,
				{ service: "test", chatId: "chat-456" },
				{ event: "test.event" },
			);

			expect(mockSetTag).toHaveBeenCalledWith("chat_id", "chat-456");
		});

		it("sets direction tag when provided in fields", () => {
			const scope = { setTag: mockSetTag } as unknown as Parameters<
				typeof setSentryScopeTags
			>[0];

			setSentryScopeTags(
				scope,
				{ service: "test" },
				{ event: "test.event", direction: "inbound" },
			);

			expect(mockSetTag).toHaveBeenCalledWith("direction", "inbound");
		});

		it("sets custom sentryTags when provided", () => {
			const scope = { setTag: mockSetTag } as unknown as Parameters<
				typeof setSentryScopeTags
			>[0];

			setSentryScopeTags(
				scope,
				{ service: "test" },
				{ event: "test.event", sentryTags: { "custom.tag": "value" } },
			);

			expect(mockSetTag).toHaveBeenCalledWith("custom.tag", "value");
		});
	});

	describe("setSentryScopeExtras", () => {
		it("sets details extra when provided", () => {
			const scope = { setExtra: mockSetExtra } as unknown as Parameters<
				typeof setSentryScopeExtras
			>[0];

			setSentryScopeExtras(
				scope,
				{ event: "test.event", details: { key: "value" } },
				undefined,
			);

			expect(mockSetExtra).toHaveBeenCalledWith("details", { key: "value" });
		});

		it("sets custom sentryExtras when provided", () => {
			const scope = { setExtra: mockSetExtra } as unknown as Parameters<
				typeof setSentryScopeExtras
			>[0];

			setSentryScopeExtras(
				scope,
				{
					event: "test.event",
					sentryExtras: { requestUrl: "https://example.com" },
				},
				undefined,
			);

			expect(mockSetExtra).toHaveBeenCalledWith(
				"requestUrl",
				"https://example.com",
			);
		});

		it("sets extras from third parameter", () => {
			const scope = { setExtra: mockSetExtra } as unknown as Parameters<
				typeof setSentryScopeExtras
			>[0];

			setSentryScopeExtras(
				scope,
				{ event: "test.event" },
				{ nodeEnv: "test", vercelEnv: "preview" },
			);

			expect(mockSetExtra).toHaveBeenCalledWith("nodeEnv", "test");
			expect(mockSetExtra).toHaveBeenCalledWith("vercelEnv", "preview");
		});

		it("does not set undefined extra values", () => {
			const scope = { setExtra: mockSetExtra } as unknown as Parameters<
				typeof setSentryScopeExtras
			>[0];

			setSentryScopeExtras(
				scope,
				{
					event: "test.event",
					sentryExtras: { defined: "value", notDefined: undefined },
				},
				undefined,
			);

			expect(mockSetExtra).toHaveBeenCalledWith("defined", "value");
			expect(mockSetExtra).not.toHaveBeenCalledWith(
				"notDefined",
				expect.anything(),
			);
		});
	});

	describe("captureToSentry", () => {
		it("calls withScope and sets tags", () => {
			captureToSentry("test", { service: "test" }, { event: "test.error" });

			expect(mockWithScope).toHaveBeenCalled();
			expect(mockSetTag).toHaveBeenCalledWith("service", "test");
			expect(mockSetTag).toHaveBeenCalledWith("event", "test.error");
		});

		it("captures exception when exception field is an Error", () => {
			const testError = new Error("Test exception");

			captureToSentry(
				"test",
				{ service: "test" },
				{ event: "test.error", exception: testError },
			);

			expect(mockCaptureException).toHaveBeenCalledWith(testError);
		});

		it("promotes error field to exception when no exception object is provided", () => {
			captureToSentry(
				"test",
				{ service: "test" },
				{ event: "test.error", error: "Something went wrong" },
			);

			expect(mockCaptureException).toHaveBeenCalledWith(
				expect.objectContaining({
					message: "Something went wrong",
				}),
			);
			expect(mockCaptureMessage).not.toHaveBeenCalled();
		});

		it("captures event as message when no error field", () => {
			captureToSentry(
				"test",
				{ service: "test" },
				{ event: "test.error.event" },
			);

			expect(mockCaptureMessage).toHaveBeenCalledWith(
				"test.error.event",
				"error",
			);
		});

		it("passes extras to scope", () => {
			captureToSentry(
				"test",
				{ service: "test" },
				{ event: "test.error" },
				{ environment: "client" },
			);

			expect(mockSetExtra).toHaveBeenCalledWith("environment", "client");
		});

		it("handles Sentry errors gracefully", () => {
			const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
			mockWithScope.mockImplementationOnce(() => {
				throw new Error("Sentry failed");
			});

			// Should not throw
			captureToSentry("test", { service: "test" }, { event: "test.error" });

			expect(errorSpy).toHaveBeenCalledWith(
				"[test] sentry capture failed",
				expect.objectContaining({
					sentryError: "Sentry failed",
					originalEvent: "test.error",
				}),
			);

			errorSpy.mockRestore();
		});
	});
});
