import { describe, expect, it, vi } from "vitest";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { NotificationGateway } from "@/modules/notifications";
import type { DebuggerEventRepository } from "@/modules/whatsapp/application/ports/debugger-event-repository";
import type { WhatsAppLogger } from "@/modules/whatsapp/application/ports/whatsapp-logger";
import type { WhatsAppWebhookSignatureValidator } from "@/modules/whatsapp/application/ports/whatsapp-webhook-validator";
import {
	createDebuggerCallbackHandler,
	type DebuggerCallbackResult,
	normalizeDebuggerCallback,
	parseDebuggerCallbackPayload,
} from "@/modules/whatsapp/infrastructure/twilio/debugger-callback-handler";

describe("debugger-callback-handler", () => {
	describe("parseDebuggerCallbackPayload", () => {
		const validPayload = {
			resource_sid: "CAxxx",
			error_code: "11200",
		};

		it("parses valid payload with all required fields", () => {
			const formData: Record<string, string> = {
				Sid: "NO00000000000000000000000000000123",
				AccountSid: "AC123",
				Timestamp: "2024-01-01T00:00:00Z",
				Level: "ERROR",
				PayloadType: "application/json",
				Payload: JSON.stringify(validPayload),
			};

			const result = parseDebuggerCallbackPayload(formData);

			expect(result).toBeDefined();
			expect(result?.Sid).toBe("NO00000000000000000000000000000123");
			expect(result?.AccountSid).toBe("AC123");
			expect(result?.Level).toBe("ERROR");
			expect(result?.Payload.error_code).toBe("11200");
		});

		it("parses WARNING level payload", () => {
			const formData: Record<string, string> = {
				Sid: "NO00000000000000000000000000000123",
				AccountSid: "AC123",
				Timestamp: "2024-01-01T00:00:00Z",
				Level: "WARNING",
				PayloadType: "application/json",
				Payload: JSON.stringify(validPayload),
			};

			const result = parseDebuggerCallbackPayload(formData);

			expect(result).toBeDefined();
			expect(result?.Level).toBe("WARNING");
		});

		it("parses payload with ParentAccountSid", () => {
			const formData: Record<string, string> = {
				Sid: "NO00000000000000000000000000000123",
				AccountSid: "AC123",
				ParentAccountSid: "AC456",
				Timestamp: "2024-01-01T00:00:00Z",
				Level: "ERROR",
				PayloadType: "application/json",
				Payload: JSON.stringify(validPayload),
			};

			const result = parseDebuggerCallbackPayload(formData);

			expect(result).toBeDefined();
			expect(result?.ParentAccountSid).toBe("AC456");
		});

		it("parses payload with nested webhook info", () => {
			const payloadWithWebhook = {
				...validPayload,
				webhook: {
					type: "message",
					request: {
						url: "https://example.com/webhook",
						method: "POST",
					},
					response: {
						status_code: 500,
						body: "Internal Server Error",
					},
				},
			};

			const formData: Record<string, string> = {
				Sid: "NO00000000000000000000000000000123",
				AccountSid: "AC123",
				Timestamp: "2024-01-01T00:00:00Z",
				Level: "ERROR",
				PayloadType: "application/json",
				Payload: JSON.stringify(payloadWithWebhook),
			};

			const result = parseDebuggerCallbackPayload(formData);

			expect(result).toBeDefined();
			expect(result?.Payload.webhook?.type).toBe("message");
			expect(result?.Payload.webhook?.request?.url).toBe(
				"https://example.com/webhook",
			);
			expect(result?.Payload.webhook?.response?.status_code).toBe(500);
		});

		it("returns undefined for missing Sid", () => {
			const formData: Record<string, string> = {
				AccountSid: "AC123",
				Timestamp: "2024-01-01T00:00:00Z",
				Level: "ERROR",
				PayloadType: "application/json",
				Payload: JSON.stringify(validPayload),
			};

			const result = parseDebuggerCallbackPayload(formData);

			expect(result).toBeUndefined();
		});

		it("returns undefined for missing AccountSid", () => {
			const formData: Record<string, string> = {
				Sid: "NO00000000000000000000000000000123",
				Timestamp: "2024-01-01T00:00:00Z",
				Level: "ERROR",
				PayloadType: "application/json",
				Payload: JSON.stringify(validPayload),
			};

			const result = parseDebuggerCallbackPayload(formData);

			expect(result).toBeUndefined();
		});

		it("returns undefined for missing Timestamp", () => {
			const formData: Record<string, string> = {
				Sid: "NO00000000000000000000000000000123",
				AccountSid: "AC123",
				Level: "ERROR",
				PayloadType: "application/json",
				Payload: JSON.stringify(validPayload),
			};

			const result = parseDebuggerCallbackPayload(formData);

			expect(result).toBeUndefined();
		});

		it("returns undefined for missing Level", () => {
			const formData: Record<string, string> = {
				Sid: "NO00000000000000000000000000000123",
				AccountSid: "AC123",
				Timestamp: "2024-01-01T00:00:00Z",
				PayloadType: "application/json",
				Payload: JSON.stringify(validPayload),
			};

			const result = parseDebuggerCallbackPayload(formData);

			expect(result).toBeUndefined();
		});

		it("returns undefined for invalid Level", () => {
			const formData: Record<string, string> = {
				Sid: "NO00000000000000000000000000000123",
				AccountSid: "AC123",
				Timestamp: "2024-01-01T00:00:00Z",
				Level: "INFO",
				PayloadType: "application/json",
				Payload: JSON.stringify(validPayload),
			};

			const result = parseDebuggerCallbackPayload(formData);

			expect(result).toBeUndefined();
		});

		it("returns undefined for invalid PayloadType", () => {
			const formData: Record<string, string> = {
				Sid: "NO00000000000000000000000000000123",
				AccountSid: "AC123",
				Timestamp: "2024-01-01T00:00:00Z",
				Level: "ERROR",
				PayloadType: "text/plain",
				Payload: JSON.stringify(validPayload),
			};

			const result = parseDebuggerCallbackPayload(formData);

			expect(result).toBeUndefined();
		});

		it("returns undefined for invalid JSON in Payload", () => {
			const formData: Record<string, string> = {
				Sid: "NO00000000000000000000000000000123",
				AccountSid: "AC123",
				Timestamp: "2024-01-01T00:00:00Z",
				Level: "ERROR",
				PayloadType: "application/json",
				Payload: "not valid json",
			};

			const result = parseDebuggerCallbackPayload(formData);

			expect(result).toBeUndefined();
		});

		it("parses payload with more_info as object containing url", () => {
			const payloadWithObjectMoreInfo = {
				...validPayload,
				more_info: {
					Msg: "Internal Server Error",
					ErrorCode: "11200",
					url: "https://svrnhost.vercel.app/api/whatsapp",
				},
			};

			const formData: Record<string, string> = {
				Sid: "NO00000000000000000000000000000123",
				AccountSid: "AC123",
				Timestamp: "2024-01-01T00:00:00Z",
				Level: "ERROR",
				PayloadType: "application/json",
				Payload: JSON.stringify(payloadWithObjectMoreInfo),
			};

			const result = parseDebuggerCallbackPayload(formData);

			expect(result).toBeDefined();
			expect(result?.Payload.more_info).toBe(
				"https://svrnhost.vercel.app/api/whatsapp",
			);
		});

		it("parses payload with more_info as object without url", () => {
			const payloadWithObjectMoreInfo = {
				...validPayload,
				more_info: {
					Msg: "Some error",
					ErrorCode: "11200",
				},
			};

			const formData: Record<string, string> = {
				Sid: "NO00000000000000000000000000000123",
				AccountSid: "AC123",
				Timestamp: "2024-01-01T00:00:00Z",
				Level: "ERROR",
				PayloadType: "application/json",
				Payload: JSON.stringify(payloadWithObjectMoreInfo),
			};

			const result = parseDebuggerCallbackPayload(formData);

			expect(result).toBeDefined();
			expect(result?.Payload.more_info).toBeUndefined();
		});

		it("parses payload with more_info as object with invalid url", () => {
			const payloadWithObjectMoreInfo = {
				...validPayload,
				more_info: {
					Msg: "Some error",
					url: "not-a-url",
				},
			};

			const formData: Record<string, string> = {
				Sid: "NO00000000000000000000000000000123",
				AccountSid: "AC123",
				Timestamp: "2024-01-01T00:00:00Z",
				Level: "ERROR",
				PayloadType: "application/json",
				Payload: JSON.stringify(payloadWithObjectMoreInfo),
			};

			const result = parseDebuggerCallbackPayload(formData);

			expect(result).toBeDefined();
			expect(result?.Payload.more_info).toBeUndefined();
		});

		it("returns undefined for empty form data", () => {
			const result = parseDebuggerCallbackPayload({});

			expect(result).toBeUndefined();
		});
	});

	describe("normalizeDebuggerCallback", () => {
		it("normalizes payload with all fields", () => {
			const payload = {
				Sid: "NO00000000000000000000000000000123",
				AccountSid: "AC123",
				ParentAccountSid: "AC456",
				Timestamp: "2024-01-01T00:00:00Z",
				Level: "ERROR" as const,
				PayloadType: "application/json" as const,
				Payload: {
					resource_sid: "CAxxx",
					error_code: "11200",
					more_info: "https://twilio.com/docs/errors/11200",
				},
			};

			const result = normalizeDebuggerCallback(payload);

			expect(result).toEqual({
				sid: "NO00000000000000000000000000000123",
				accountSid: "AC123",
				parentAccountSid: "AC456",
				timestamp: "2024-01-01T00:00:00Z",
				level: "ERROR",
				payload: {
					resource_sid: "CAxxx",
					error_code: "11200",
					more_info: "https://twilio.com/docs/errors/11200",
				},
			});
		});

		it("normalizes payload without optional fields", () => {
			const payload = {
				Sid: "NO00000000000000000000000000000456",
				AccountSid: "AC123",
				Timestamp: "2024-01-01T00:00:00Z",
				Level: "WARNING" as const,
				PayloadType: "application/json" as const,
				Payload: {
					error_code: "11200",
				},
			};

			const result = normalizeDebuggerCallback(payload);

			expect(result).toEqual({
				sid: "NO00000000000000000000000000000456",
				accountSid: "AC123",
				parentAccountSid: undefined,
				timestamp: "2024-01-01T00:00:00Z",
				level: "WARNING",
				payload: {
					error_code: "11200",
				},
			});
		});
	});

	describe("createDebuggerCallbackHandler", () => {
		const createFormDataRequest = (formData: Record<string, string>) => {
			const body = new URLSearchParams(formData).toString();
			return new Request("https://example.com/api/twilio/debugger", {
				method: "POST",
				body,
				headers: {
					"Content-Type": "application/x-www-form-urlencoded",
					"x-twilio-signature": "valid-signature",
				},
			});
		};

		const validPayloadJson = JSON.stringify({
			resource_sid: "CAxxx",
			error_code: "11200",
			more_info: "https://twilio.com/docs/errors/11200",
		});

		const mockSignatureValidator: WhatsAppWebhookSignatureValidator = {
			assertConfigured: vi.fn(),
			validateSignature: () => true,
		};

		const mockLogger: WhatsAppLogger = {
			log: vi.fn(),
		};

		const mockNotificationGateway: NotificationGateway = {
			sendAdminAlert: vi.fn().mockResolvedValue(undefined),
		};

		const mockDebuggerEventRepository: DebuggerEventRepository = {
			save: vi.fn().mockResolvedValue(undefined),
			listRecent: vi.fn().mockResolvedValue([]),
			countByLevel: vi.fn().mockResolvedValue({}),
		};

		const mockClock: Clock = {
			now: vi.fn(() => new Date("2025-06-15T12:00:00Z")),
		};

		const mockDeps = {
			signatureValidator: mockSignatureValidator,
			logger: mockLogger,
			notificationGateway: mockNotificationGateway,
			debuggerEventRepository: mockDebuggerEventRepository,
			clock: mockClock,
		};

		const isDebuggerCallbackResult = (
			result: DebuggerCallbackResult | Response,
		): result is DebuggerCallbackResult => !(result instanceof Response);

		it("returns isError=true and sends notification for ERROR level", async () => {
			const notificationMock = vi.fn().mockResolvedValue(undefined);
			mockDebuggerEventRepository.save.mockClear();
			const deps = {
				...mockDeps,
				notificationGateway: { sendAdminAlert: notificationMock },
			};
			const handler = createDebuggerCallbackHandler(deps);
			const request = createFormDataRequest({
				Sid: "NO00000000000000000000000000000123",
				AccountSid: "AC123",
				Timestamp: "2024-01-01T00:00:00Z",
				Level: "ERROR",
				PayloadType: "application/json",
				Payload: validPayloadJson,
			});

			const result = await handler({
				request,
				requestUrl: "https://example.com/api/twilio/debugger",
			});

			expect(isDebuggerCallbackResult(result)).toBe(true);
			if (!isDebuggerCallbackResult(result)) {
				return;
			}
			expect(result.success).toBe(true);
			expect(result.level).toBe("ERROR");
			expect(result.isError).toBe(true);
			expect(result.notificationSent).toBe(true);
			expect(notificationMock).toHaveBeenCalledWith({
				title: "Twilio Error: 11200",
				message: expect.stringContaining("CAxxx"),
			});
			expect(deps.debuggerEventRepository.save).toHaveBeenCalled();
		});

		it("returns isError=false and no notification for WARNING level", async () => {
			const notificationMock = vi.fn().mockResolvedValue(undefined);
			mockDebuggerEventRepository.save.mockClear();
			const deps = {
				...mockDeps,
				notificationGateway: { sendAdminAlert: notificationMock },
			};
			const handler = createDebuggerCallbackHandler(deps);
			const request = createFormDataRequest({
				Sid: "NO00000000000000000000000000000123",
				AccountSid: "AC123",
				Timestamp: "2024-01-01T00:00:00Z",
				Level: "WARNING",
				PayloadType: "application/json",
				Payload: validPayloadJson,
			});

			const result = await handler({
				request,
				requestUrl: "https://example.com/api/twilio/debugger",
			});

			expect(isDebuggerCallbackResult(result)).toBe(true);
			if (!isDebuggerCallbackResult(result)) {
				return;
			}
			expect(result.success).toBe(true);
			expect(result.level).toBe("WARNING");
			expect(result.isError).toBe(false);
			expect(result.notificationSent).toBe(false);
			expect(notificationMock).not.toHaveBeenCalled();
			expect(deps.debuggerEventRepository.save).toHaveBeenCalled();
		});

		it("returns 403 Response for missing signature", async () => {
			const handler = createDebuggerCallbackHandler(mockDeps);
			const body = new URLSearchParams({
				Sid: "NO00000000000000000000000000000123",
				AccountSid: "AC123",
				Timestamp: "2024-01-01T00:00:00Z",
				Level: "ERROR",
				PayloadType: "application/json",
				Payload: validPayloadJson,
			}).toString();
			const request = new Request("https://example.com/api/twilio/debugger", {
				method: "POST",
				body,
				headers: {
					"Content-Type": "application/x-www-form-urlencoded",
				},
			});

			const result = await handler({
				request,
				requestUrl: "https://example.com/api/twilio/debugger",
			});

			expect(result instanceof Response).toBe(true);
			expect((result as Response).status).toBe(403);
		});

		it("returns 403 Response for invalid signature", async () => {
			const invalidSignatureValidator: WhatsAppWebhookSignatureValidator = {
				assertConfigured: vi.fn(),
				validateSignature: () => false,
			};
			const depsWithInvalidSig = {
				...mockDeps,
				signatureValidator: invalidSignatureValidator,
			};
			const handler = createDebuggerCallbackHandler(depsWithInvalidSig);
			const request = createFormDataRequest({
				Sid: "NO00000000000000000000000000000123",
				AccountSid: "AC123",
				Timestamp: "2024-01-01T00:00:00Z",
				Level: "ERROR",
				PayloadType: "application/json",
				Payload: validPayloadJson,
			});

			const result = await handler({
				request,
				requestUrl: "https://example.com/api/twilio/debugger",
			});

			expect(result instanceof Response).toBe(true);
			expect((result as Response).status).toBe(403);
		});

		it("returns 500 Response for config preflight errors without reading form data", async () => {
			const assertConfigured = vi.fn(() => {
				throw new Error("Missing TWILIO_AUTH_TOKEN");
			});
			const validateSignature = vi.fn().mockReturnValue(true);
			const depsWithInvalidConfig = {
				...mockDeps,
				signatureValidator: {
					assertConfigured,
					validateSignature,
				},
			};
			const handler = createDebuggerCallbackHandler(depsWithInvalidConfig);
			const request = createFormDataRequest({
				Sid: "NO00000000000000000000000000000123",
				AccountSid: "AC123",
				Timestamp: "2024-01-01T00:00:00Z",
				Level: "ERROR",
				PayloadType: "application/json",
				Payload: validPayloadJson,
			});
			const formDataSpy = vi.spyOn(request, "formData");

			const result = await handler({
				request,
				requestUrl: "https://example.com/api/twilio/debugger",
			});

			expect(result instanceof Response).toBe(true);
			expect((result as Response).status).toBe(500);
			expect(formDataSpy).not.toHaveBeenCalled();
			expect(assertConfigured).toHaveBeenCalledOnce();
			expect(validateSignature).not.toHaveBeenCalled();
		});

		it("returns 400 Response for invalid payload", async () => {
			const handler = createDebuggerCallbackHandler(mockDeps);
			const request = createFormDataRequest({
				Sid: "NO00000000000000000000000000000123",
			});

			const result = await handler({
				request,
				requestUrl: "https://example.com/api/twilio/debugger",
			});

			expect(result instanceof Response).toBe(true);
			expect((result as Response).status).toBe(400);
		});

		it("returns 400 Response for invalid JSON in Payload field", async () => {
			const handler = createDebuggerCallbackHandler(mockDeps);
			const request = createFormDataRequest({
				Sid: "NO00000000000000000000000000000123",
				AccountSid: "AC123",
				Timestamp: "2024-01-01T00:00:00Z",
				Level: "ERROR",
				PayloadType: "application/json",
				Payload: "not valid json",
			});

			const result = await handler({
				request,
				requestUrl: "https://example.com/api/twilio/debugger",
			});

			expect(result instanceof Response).toBe(true);
			expect((result as Response).status).toBe(400);
		});

		it("handles notification gateway error gracefully", async () => {
			const failingNotificationGateway: NotificationGateway = {
				sendAdminAlert: vi.fn().mockRejectedValue(new Error("Network error")),
			};
			const deps = {
				...mockDeps,
				notificationGateway: failingNotificationGateway,
			};
			const handler = createDebuggerCallbackHandler(deps);
			const request = createFormDataRequest({
				Sid: "NO00000000000000000000000000000123",
				AccountSid: "AC123",
				Timestamp: "2024-01-01T00:00:00Z",
				Level: "ERROR",
				PayloadType: "application/json",
				Payload: validPayloadJson,
			});

			const result = await handler({
				request,
				requestUrl: "https://example.com/api/twilio/debugger",
			});

			expect(isDebuggerCallbackResult(result)).toBe(true);
			if (!isDebuggerCallbackResult(result)) {
				return;
			}
			expect(result.success).toBe(true);
			expect(result.isError).toBe(true);
			expect(result.notificationSent).toBe(false);
		});

		it("uses clock.now() as receivedAt when timestamp is invalid", async () => {
			const clockNow = new Date("2025-06-15T12:00:00Z");
			const saveMock = vi.fn().mockResolvedValue(undefined);
			const clock: Clock = { now: vi.fn(() => clockNow) };
			const deps = {
				...mockDeps,
				debuggerEventRepository: {
					...mockDebuggerEventRepository,
					save: saveMock,
				},
				clock,
			};
			const handler = createDebuggerCallbackHandler(deps);
			const request = createFormDataRequest({
				Sid: "NO00000000000000000000000000000123",
				AccountSid: "AC123",
				Timestamp: "not-a-valid-date",
				Level: "WARNING",
				PayloadType: "application/json",
				Payload: validPayloadJson,
			});

			const result = await handler({
				request,
				requestUrl: "https://example.com/api/twilio/debugger",
			});

			expect(isDebuggerCallbackResult(result)).toBe(true);
			expect(saveMock).toHaveBeenCalledWith(
				expect.objectContaining({ receivedAt: clockNow }),
			);
		});

		it("succeeds when more_info is an object without a url", async () => {
			const saveMock = vi.fn().mockResolvedValue(undefined);
			const notificationMock = vi.fn().mockResolvedValue(undefined);
			const deps = {
				...mockDeps,
				debuggerEventRepository: {
					...mockDebuggerEventRepository,
					save: saveMock,
				},
				notificationGateway: { sendAdminAlert: notificationMock },
			};
			const handler = createDebuggerCallbackHandler(deps);
			const request = createFormDataRequest({
				Sid: "NO00000000000000000000000000000123",
				AccountSid: "AC123",
				Timestamp: "2024-01-01T00:00:00Z",
				Level: "ERROR",
				PayloadType: "application/json",
				Payload: JSON.stringify({
					resource_sid: "CAxxx",
					error_code: "11200",
					more_info: { Msg: "Some error", ErrorCode: "11200" },
				}),
			});

			const result = await handler({
				request,
				requestUrl: "https://example.com/api/twilio/debugger",
			});

			expect(isDebuggerCallbackResult(result)).toBe(true);
			if (!isDebuggerCallbackResult(result)) {
				return;
			}
			expect(result.success).toBe(true);
			expect(saveMock).toHaveBeenCalledWith(
				expect.not.objectContaining({ moreInfoUrl: expect.anything() }),
			);
		});

		it("uses parsed timestamp as receivedAt when timestamp is valid", async () => {
			const saveMock = vi.fn().mockResolvedValue(undefined);
			const clock: Clock = {
				now: vi.fn(() => new Date("2025-06-15T12:00:00Z")),
			};
			const deps = {
				...mockDeps,
				debuggerEventRepository: {
					...mockDebuggerEventRepository,
					save: saveMock,
				},
				clock,
			};
			const handler = createDebuggerCallbackHandler(deps);
			const request = createFormDataRequest({
				Sid: "NO00000000000000000000000000000123",
				AccountSid: "AC123",
				Timestamp: "2024-01-01T00:00:00Z",
				Level: "WARNING",
				PayloadType: "application/json",
				Payload: validPayloadJson,
			});

			const result = await handler({
				request,
				requestUrl: "https://example.com/api/twilio/debugger",
			});

			expect(isDebuggerCallbackResult(result)).toBe(true);
			expect(saveMock).toHaveBeenCalledWith(
				expect.objectContaining({
					receivedAt: new Date("2024-01-01T00:00:00Z"),
				}),
			);
			expect(clock.now).not.toHaveBeenCalled();
		});
	});
});
