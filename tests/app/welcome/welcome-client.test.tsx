import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WelcomePageData } from "@/app/welcome/types";

const { fetchWelcomeData } = vi.hoisted(() => ({
	fetchWelcomeData: vi.fn(),
}));

vi.mock("@/modules/branding/config/shared", () => ({
	brandHomepageUrl: null,
	brandName: "Testing",
}));

vi.mock("@/app/welcome/actions", () => ({
	fetchWelcomeData,
}));

import { WelcomeClient } from "@/app/welcome/welcome-client";

const TEST_WHATSAPP_URL = "https://wa.me/1234567890";

function createReadyData(
	overrides: Partial<WelcomePageData.ReadyData> = {},
): WelcomePageData.ReadyData {
	return {
		userName: "Test Member",
		userEmail: "member@example.com",
		userPhone: "+15551234567",
		tierName: "Gold",
		tierBenefits: ["Priority support"],
		whatsappUrl: TEST_WHATSAPP_URL,
		whatsappQrImageUrl: "data:image/png;base64,abc",
		receiptUrl: null,
		trialEndDate: null,
		renewalDate: null,
		...overrides,
	};
}

describe("WelcomeClient", () => {
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
		vi.useRealTimers();
		window.sessionStorage.clear();
	});

	it("shows error fallback when a retry fails", async () => {
		const originalSetTimeout = globalThis.setTimeout;
		const setTimeoutSpy = vi
			.spyOn(globalThis, "setTimeout")
			.mockImplementation((callback, delay, ...args) => {
				if (typeof callback === "function" && delay === 5000) {
					return originalSetTimeout(callback, 0, ...args);
				}
				return originalSetTimeout(callback, delay, ...args);
			});

		fetchWelcomeData
			.mockResolvedValueOnce({ status: "processing" })
			.mockRejectedValueOnce(new Error("Network issue"));

		render(<WelcomeClient sessionId="session-123" />);

		await waitFor(() => {
			expect(screen.getByText("Something Went Wrong")).toBeTruthy();
		});

		expect(
			screen.getByText("Failed to load welcome data. Please refresh the page."),
		).toBeTruthy();
		expect(setTimeoutSpy).toHaveBeenCalled();
		expect(fetchWelcomeData).toHaveBeenCalledTimes(2);
	});

	it("redirects to WhatsApp URL immediately when ready", async () => {
		const locationAssignSpy = vi.fn();
		vi.stubGlobal("location", {
			...window.location,
			assign: locationAssignSpy,
		});

		fetchWelcomeData.mockResolvedValueOnce({
			status: "ready",
			data: createReadyData(),
		});

		render(<WelcomeClient sessionId="session-ready" />);
		await waitFor(() => {
			expect(locationAssignSpy).toHaveBeenCalledWith(TEST_WHATSAPP_URL);
		});

		expect(
			screen.queryByText("Redirecting to WhatsApp in (5 seconds)"),
		).toBeNull();
		expect(screen.getByText("Open WhatsApp")).toBeTruthy();
		expect(screen.getByRole("link", { name: "Open WhatsApp" })).toBeTruthy();
	});

	it("redirects only once per checkout session", async () => {
		const locationAssignSpy = vi.fn();
		vi.stubGlobal("location", {
			...window.location,
			assign: locationAssignSpy,
		});

		fetchWelcomeData.mockResolvedValue({
			status: "ready",
			data: createReadyData(),
		});

		const firstRender = render(<WelcomeClient sessionId="session-once" />);
		await waitFor(() => {
			expect(locationAssignSpy).toHaveBeenCalledTimes(1);
		});
		firstRender.unmount();

		render(<WelcomeClient sessionId="session-once" />);
		await waitFor(() => {
			expect(fetchWelcomeData).toHaveBeenCalledTimes(2);
		});

		expect(locationAssignSpy).toHaveBeenCalledTimes(1);
		expect(screen.getByRole("link", { name: "Open WhatsApp" })).toBeTruthy();
	});

	it("renders WhatsApp QR with mobile-hidden classes", async () => {
		fetchWelcomeData.mockResolvedValueOnce({
			status: "ready",
			data: createReadyData(),
		});

		render(<WelcomeClient sessionId="session-qr" />);

		const qrImage = await screen.findByAltText("WhatsApp QR Code");
		const qrContainer = qrImage.parentElement;
		expect(qrContainer).toBeTruthy();
		expect(qrContainer?.className).toContain("hidden");
		expect(qrContainer?.className).toContain("md:flex");
	});
});
