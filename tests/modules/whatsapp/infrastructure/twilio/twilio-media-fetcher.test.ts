import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TwilioConfig } from "@/modules/whatsapp/config";

const mockLogger = {
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn(),
	debug: vi.fn(),
};

vi.mock("@/modules/kernel/observability", () => ({
	createLogger: () => mockLogger,
}));

function generateFakeAccountSid(): string {
	return `AC${"a".repeat(32)}`;
}

function generateFakeAuthToken(): string {
	return "fake-auth-token-for-testing";
}

const mockTwilioConfig: TwilioConfig = {
	accountSid: generateFakeAccountSid(),
	authToken: generateFakeAuthToken(),
	whatsappWebhookUrl: "https://example.com/webhook",
	statusCallbackUrl: "https://example.com/status",
	messagingServiceSid: null,
	whatsappFrom: "+14155551234" as TwilioConfig["whatsappFrom"],
	whatsappButtonsContentSid: null,
	hasSender: true,
};

describe("createTwilioMediaFetcher", () => {
	beforeEach(() => {
		vi.resetModules();
		vi.clearAllMocks();
		vi.unstubAllGlobals();
	});

	it("fetches media with Basic Auth credentials", async () => {
		const mockBlob = new Blob(["test content"], { type: "image/jpeg" });
		const mockResponse = {
			ok: true,
			blob: vi.fn().mockResolvedValue(mockBlob),
			headers: new Map([
				["content-type", "image/jpeg"],
				["content-disposition", 'attachment; filename="image.jpg"'],
			]) as unknown as Headers,
		};

		const mockFetch = vi.fn().mockResolvedValue(mockResponse);
		vi.stubGlobal("fetch", mockFetch);

		const { createTwilioMediaFetcher } = await import(
			"@/modules/whatsapp/infrastructure/twilio/twilio-media-fetcher"
		);

		const fetcher = createTwilioMediaFetcher({
			twilioConfig: mockTwilioConfig,
		});

		const result = await fetcher.fetchMedia({
			url: "https://api.twilio.com/media/test123",
			contentType: "image/jpeg",
		});

		expect(mockFetch).toHaveBeenCalledWith(
			"https://api.twilio.com/media/test123",
			{
				headers: {
					Authorization: `Basic ${Buffer.from(`${mockTwilioConfig.accountSid}:${mockTwilioConfig.authToken}`).toString("base64")}`,
				},
			},
		);
		expect(result.blob).toBe(mockBlob);
		expect(result.contentType).toBe("image/jpeg");
	});

	it("extracts filename from Content-Disposition header", async () => {
		const mockBlob = new Blob(["test content"], { type: "image/png" });
		const mockHeaders = new Headers();
		mockHeaders.set("content-type", "image/png");
		mockHeaders.set(
			"content-disposition",
			'attachment; filename="my-image.png"',
		);

		const mockResponse = {
			ok: true,
			blob: vi.fn().mockResolvedValue(mockBlob),
			headers: mockHeaders,
		};

		vi.stubGlobal("fetch", vi.fn().mockResolvedValue(mockResponse));

		const { createTwilioMediaFetcher } = await import(
			"@/modules/whatsapp/infrastructure/twilio/twilio-media-fetcher"
		);

		const fetcher = createTwilioMediaFetcher({
			twilioConfig: mockTwilioConfig,
		});

		const result = await fetcher.fetchMedia({
			url: "https://api.twilio.com/media/abc123",
			contentType: "image/png",
		});

		expect(result.filename).toBe("my-image.png");
	});

	it("generates filename from URL when Content-Disposition is missing", async () => {
		const mockBlob = new Blob(["test content"], { type: "image/jpeg" });
		const mockHeaders = new Headers();
		mockHeaders.set("content-type", "image/jpeg");

		const mockResponse = {
			ok: true,
			blob: vi.fn().mockResolvedValue(mockBlob),
			headers: mockHeaders,
		};

		vi.stubGlobal("fetch", vi.fn().mockResolvedValue(mockResponse));

		const { createTwilioMediaFetcher } = await import(
			"@/modules/whatsapp/infrastructure/twilio/twilio-media-fetcher"
		);

		const fetcher = createTwilioMediaFetcher({
			twilioConfig: mockTwilioConfig,
		});

		const result = await fetcher.fetchMedia({
			url: "https://api.twilio.com/media/ME123456",
			contentType: "image/jpeg",
		});

		expect(result.filename).toBe("ME123456.jpeg");
	});

	it("throws error when fetch fails", async () => {
		const mockResponse = {
			ok: false,
			status: 401,
			statusText: "Unauthorized",
		};

		vi.stubGlobal("fetch", vi.fn().mockResolvedValue(mockResponse));

		const { createTwilioMediaFetcher } = await import(
			"@/modules/whatsapp/infrastructure/twilio/twilio-media-fetcher"
		);

		const fetcher = createTwilioMediaFetcher({
			twilioConfig: mockTwilioConfig,
		});

		await expect(
			fetcher.fetchMedia({
				url: "https://api.twilio.com/media/test123",
				contentType: "image/jpeg",
			}),
		).rejects.toThrow("Failed to fetch media: 401 Unauthorized");
	});

	it("uses provided content type when response has no content-type header", async () => {
		const mockBlob = new Blob(["test content"], { type: "image/jpeg" });
		const mockHeaders = new Headers();

		const mockResponse = {
			ok: true,
			blob: vi.fn().mockResolvedValue(mockBlob),
			headers: mockHeaders,
		};

		vi.stubGlobal("fetch", vi.fn().mockResolvedValue(mockResponse));

		const { createTwilioMediaFetcher } = await import(
			"@/modules/whatsapp/infrastructure/twilio/twilio-media-fetcher"
		);

		const fetcher = createTwilioMediaFetcher({
			twilioConfig: mockTwilioConfig,
		});

		const result = await fetcher.fetchMedia({
			url: "https://api.twilio.com/media/test123",
			contentType: "image/gif",
		});

		expect(result.contentType).toBe("image/gif");
	});

	it("throws error when network request fails", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn().mockRejectedValue(new Error("Network error")),
		);

		const { createTwilioMediaFetcher } = await import(
			"@/modules/whatsapp/infrastructure/twilio/twilio-media-fetcher"
		);

		const fetcher = createTwilioMediaFetcher({
			twilioConfig: mockTwilioConfig,
		});

		await expect(
			fetcher.fetchMedia({
				url: "https://api.twilio.com/media/test123",
				contentType: "image/jpeg",
			}),
		).rejects.toThrow("Network error");
	});

	it("throws TwilioMediaFetchError with url and cause when fetch rejects, and logs the failure", async () => {
		const testUrl = "https://api.twilio.com/media/ME123456";
		const originalError = new Error("Connection refused");

		vi.stubGlobal("fetch", vi.fn().mockRejectedValue(originalError));

		const { createTwilioMediaFetcher } = await import(
			"@/modules/whatsapp/infrastructure/twilio/twilio-media-fetcher"
		);

		const fetcher = createTwilioMediaFetcher({
			twilioConfig: mockTwilioConfig,
		});

		await expect(
			fetcher.fetchMedia({ url: testUrl, contentType: "image/jpeg" }),
		).rejects.toMatchObject({
			name: "TwilioMediaFetchError",
			code: "twilio:media_fetch_error",
			message: expect.stringContaining("Connection refused"),
			details: { url: testUrl },
			cause: originalError,
		});

		expect(mockLogger.error).toHaveBeenCalledWith({
			event: "whatsapp.media.fetch_failed",
			error: String(originalError),
			details: { url: testUrl },
		});
	});

	it("handles Content-Disposition with single quotes", async () => {
		const mockBlob = new Blob(["test content"], { type: "image/png" });
		const mockHeaders = new Headers();
		mockHeaders.set("content-type", "image/png");
		mockHeaders.set("content-disposition", "attachment; filename='photo.png'");

		const mockResponse = {
			ok: true,
			blob: vi.fn().mockResolvedValue(mockBlob),
			headers: mockHeaders,
		};

		vi.stubGlobal("fetch", vi.fn().mockResolvedValue(mockResponse));

		const { createTwilioMediaFetcher } = await import(
			"@/modules/whatsapp/infrastructure/twilio/twilio-media-fetcher"
		);

		const fetcher = createTwilioMediaFetcher({
			twilioConfig: mockTwilioConfig,
		});

		const result = await fetcher.fetchMedia({
			url: "https://api.twilio.com/media/abc123",
			contentType: "image/png",
		});

		expect(result.filename).toBe("photo.png");
	});

	it("handles UTF-8 encoded filename in Content-Disposition", async () => {
		const mockBlob = new Blob(["test content"], { type: "image/jpeg" });
		const mockHeaders = new Headers();
		mockHeaders.set("content-type", "image/jpeg");
		mockHeaders.set(
			"content-disposition",
			"attachment; filename*=UTF-8''my%20image.jpeg",
		);

		const mockResponse = {
			ok: true,
			blob: vi.fn().mockResolvedValue(mockBlob),
			headers: mockHeaders,
		};

		vi.stubGlobal("fetch", vi.fn().mockResolvedValue(mockResponse));

		const { createTwilioMediaFetcher } = await import(
			"@/modules/whatsapp/infrastructure/twilio/twilio-media-fetcher"
		);

		const fetcher = createTwilioMediaFetcher({
			twilioConfig: mockTwilioConfig,
		});

		const result = await fetcher.fetchMedia({
			url: "https://api.twilio.com/media/abc123",
			contentType: "image/jpeg",
		});

		expect(result.filename).toBe("my%20image.jpeg");
	});

	it("handles content type with parameters", async () => {
		const mockBlob = new Blob(["test content"], { type: "text/plain" });
		const mockHeaders = new Headers();
		mockHeaders.set("content-type", "text/plain; charset=utf-8");

		const mockResponse = {
			ok: true,
			blob: vi.fn().mockResolvedValue(mockBlob),
			headers: mockHeaders,
		};

		vi.stubGlobal("fetch", vi.fn().mockResolvedValue(mockResponse));

		const { createTwilioMediaFetcher } = await import(
			"@/modules/whatsapp/infrastructure/twilio/twilio-media-fetcher"
		);

		const fetcher = createTwilioMediaFetcher({
			twilioConfig: mockTwilioConfig,
		});

		const result = await fetcher.fetchMedia({
			url: "https://api.twilio.com/media/ME789",
			contentType: "text/plain",
		});

		expect(result.contentType).toBe("text/plain; charset=utf-8");
		expect(result.filename).toBe("ME789.plain");
	});
});
