import { describe, expect, it, vi } from "vitest";
import { asMessageSid } from "@/modules/kernel/domain/ids";
import type { TwilioClient } from "@/modules/whatsapp/infrastructure/twilio/twilio-client-factory";
import { createTwilioMessageStatusAdapter } from "@/modules/whatsapp/infrastructure/twilio/twilio-message-status-adapter";

const createMockTwilioClient = (): TwilioClient => {
	const mockClient = {
		messages: vi.fn(),
	} as unknown as TwilioClient;

	return mockClient;
};

describe("twilio-message-status-adapter", () => {
	it("maps Twilio message status response", async () => {
		const mockClient = createMockTwilioClient();
		const fetch = vi.fn().mockResolvedValue({
			sid: "SM00000000000000000000000000000123",
			status: "delivered",
			errorCode: 63_016,
			errorMessage: "Outside allowed window",
		});
		vi.mocked(mockClient.messages).mockReturnValue({ fetch } as never);

		const adapter = createTwilioMessageStatusAdapter({ client: mockClient });
		const result = await adapter.fetchMessageStatus(
			asMessageSid("SM00000000000000000000000000000123"),
		);

		expect(result).toEqual({
			messageSid: asMessageSid("SM00000000000000000000000000000123"),
			status: "delivered",
			errorCode: "63016",
			errorMessage: "Outside allowed window",
		});
	});

	it("throws when parsed SID has invalid format", async () => {
		const mockClient = createMockTwilioClient();
		const inputSid = asMessageSid("SM00000000000000000000000000000123");
		const fetch = vi.fn().mockResolvedValue({
			sid: "INVALID_SID_FORMAT",
			status: "delivered",
		});
		vi.mocked(mockClient.messages).mockReturnValue({ fetch } as never);

		const adapter = createTwilioMessageStatusAdapter({ client: mockClient });

		await expect(adapter.fetchMessageStatus(inputSid)).rejects.toThrow();
	});

	it("throws when response is invalid", async () => {
		const mockClient = createMockTwilioClient();
		const fetch = vi.fn().mockResolvedValue({ foo: "bar" });
		vi.mocked(mockClient.messages).mockReturnValue({ fetch } as never);

		const adapter = createTwilioMessageStatusAdapter({ client: mockClient });

		await expect(
			adapter.fetchMessageStatus(
				asMessageSid("SM00000000000000000000000000000123"),
			),
		).rejects.toThrow("Invalid Twilio message response");
	});

	it("maps 'scheduled' status to 'queued'", async () => {
		const mockClient = createMockTwilioClient();
		const fetch = vi.fn().mockResolvedValue({
			sid: "SM00000000000000000000000000000123",
			status: "scheduled",
		});
		vi.mocked(mockClient.messages).mockReturnValue({ fetch } as never);

		const adapter = createTwilioMessageStatusAdapter({ client: mockClient });
		const result = await adapter.fetchMessageStatus(
			asMessageSid("SM00000000000000000000000000000123"),
		);

		expect(result.status).toBe("queued");
	});

	it("maps 'receiving' status to 'queued'", async () => {
		const mockClient = createMockTwilioClient();
		const fetch = vi.fn().mockResolvedValue({
			sid: "SM00000000000000000000000000000123",
			status: "receiving",
		});
		vi.mocked(mockClient.messages).mockReturnValue({ fetch } as never);

		const adapter = createTwilioMessageStatusAdapter({ client: mockClient });
		const result = await adapter.fetchMessageStatus(
			asMessageSid("SM00000000000000000000000000000123"),
		);

		expect(result.status).toBe("queued");
	});

	it("maps 'received' status to 'delivered'", async () => {
		const mockClient = createMockTwilioClient();
		const fetch = vi.fn().mockResolvedValue({
			sid: "SM00000000000000000000000000000123",
			status: "received",
		});
		vi.mocked(mockClient.messages).mockReturnValue({ fetch } as never);

		const adapter = createTwilioMessageStatusAdapter({ client: mockClient });
		const result = await adapter.fetchMessageStatus(
			asMessageSid("SM00000000000000000000000000000123"),
		);

		expect(result.status).toBe("delivered");
	});

	it("maps 'partially_delivered' status to 'delivered'", async () => {
		const mockClient = createMockTwilioClient();
		const fetch = vi.fn().mockResolvedValue({
			sid: "SM00000000000000000000000000000123",
			status: "partially_delivered",
		});
		vi.mocked(mockClient.messages).mockReturnValue({ fetch } as never);

		const adapter = createTwilioMessageStatusAdapter({ client: mockClient });
		const result = await adapter.fetchMessageStatus(
			asMessageSid("SM00000000000000000000000000000123"),
		);

		expect(result.status).toBe("delivered");
	});

	it("maps unknown status to 'queued' as safe default", async () => {
		const mockClient = createMockTwilioClient();
		const fetch = vi.fn().mockResolvedValue({
			sid: "SM00000000000000000000000000000123",
			status: "some_future_twilio_status",
		});
		vi.mocked(mockClient.messages).mockReturnValue({ fetch } as never);

		const adapter = createTwilioMessageStatusAdapter({ client: mockClient });
		const result = await adapter.fetchMessageStatus(
			asMessageSid("SM00000000000000000000000000000123"),
		);

		expect(result.status).toBe("queued");
	});

	it("maps terminal failure statuses correctly", async () => {
		const mockClient = createMockTwilioClient();
		const fetch = vi.fn().mockResolvedValue({
			sid: "SM00000000000000000000000000000123",
			status: "failed",
			errorCode: 30_001,
			errorMessage: "Queue overflow",
		});
		vi.mocked(mockClient.messages).mockReturnValue({ fetch } as never);

		const adapter = createTwilioMessageStatusAdapter({ client: mockClient });
		const result = await adapter.fetchMessageStatus(
			asMessageSid("SM00000000000000000000000000000123"),
		);

		expect(result).toEqual({
			messageSid: asMessageSid("SM00000000000000000000000000000123"),
			status: "failed",
			errorCode: "30001",
			errorMessage: "Queue overflow",
		});
	});
});
