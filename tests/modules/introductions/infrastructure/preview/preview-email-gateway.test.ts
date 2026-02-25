import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPreviewEmailGateway } from "@/modules/introductions/infrastructure/preview/preview-email-gateway";

const mockLogger = {
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn(),
	debug: vi.fn(),
};

const capturedAt = new Date("2026-02-24T10:00:00.000Z");
const mockClock = {
	now: vi.fn(() => capturedAt),
};

describe("createPreviewEmailGateway", () => {
	let gateway: ReturnType<typeof createPreviewEmailGateway>;

	beforeEach(() => {
		vi.clearAllMocks();
		gateway = createPreviewEmailGateway({
			clock: mockClock,
			logger: mockLogger as never,
		});
	});

	it("returns a synthetic email ID without sending", async () => {
		const result = await gateway.sendEmail({
			to: "test@example.com" as never,
			subject: "Test Subject",
			react: createElement("div", null, "Hello"),
		});

		expect(result.id).toMatch(/^preview_/);
	});

	it("captures the last preview", async () => {
		expect(gateway.getLastPreview()).toBeUndefined();

		await gateway.sendEmail({
			to: ["a@example.com" as never, "b@example.com" as never],
			subject: "Intro: A and B",
			react: createElement("div", null, "Body"),
		});

		const preview = gateway.getLastPreview();
		expect(preview).toBeDefined();
		expect(preview?.subject).toBe("Intro: A and B");
		expect(preview?.to).toHaveLength(2);
		expect(preview?.previewId).toMatch(/^preview_/);
		expect(preview?.capturedAt).toEqual(capturedAt);
	});

	it("overwrites previous preview on subsequent sends", async () => {
		await gateway.sendEmail({
			to: "first@example.com" as never,
			subject: "First",
			react: createElement("div"),
		});
		await gateway.sendEmail({
			to: "second@example.com" as never,
			subject: "Second",
			react: createElement("div"),
		});

		const preview = gateway.getLastPreview();
		expect(preview?.subject).toBe("Second");
	});

	it("normalizes single recipient to array", async () => {
		await gateway.sendEmail({
			to: "single@example.com" as never,
			subject: "Single",
			react: createElement("div"),
		});

		const preview = gateway.getLastPreview();
		expect(preview?.to).toEqual(["single@example.com"]);
	});

	it("logs preview capture event", async () => {
		await gateway.sendEmail({
			to: "test@example.com" as never,
			subject: "Log Test",
			react: createElement("div"),
		});

		expect(mockLogger.info).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "demo.email.preview_captured",
				details: expect.objectContaining({
					subject: "Log Test",
					recipientCount: 1,
				}),
			}),
		);
	});

	it("scopes preview ids per gateway instance", async () => {
		const firstGateway = createPreviewEmailGateway({
			clock: mockClock,
			logger: mockLogger as never,
		});
		const secondGateway = createPreviewEmailGateway({
			clock: mockClock,
			logger: mockLogger as never,
		});

		const firstResult = await firstGateway.sendEmail({
			to: "first@example.com" as never,
			subject: "First",
			react: createElement("div"),
		});
		const secondResult = await secondGateway.sendEmail({
			to: "second@example.com" as never,
			subject: "Second",
			react: createElement("div"),
		});

		expect(firstResult.id).toBe("preview_1");
		expect(secondResult.id).toBe("preview_1");
	});
});
