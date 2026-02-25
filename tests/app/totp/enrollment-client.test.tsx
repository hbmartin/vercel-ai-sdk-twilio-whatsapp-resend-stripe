import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EnrollmentState } from "@/app/totp/enroll/[token]/types";

const mocks = vi.hoisted(() => ({
	push: vi.fn(),
	refresh: vi.fn(),
	actionState: { status: "idle" } as EnrollmentState,
	isPending: false,
}));

vi.mock("next/navigation", () => ({
	useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}));

vi.mock("react", async (importOriginal) => {
	const actual = await importOriginal<typeof import("react")>();
	return {
		...actual,
		useActionState: () => [mocks.actionState, vi.fn(), mocks.isPending],
	};
});

vi.mock("@/app/totp/enroll/[token]/actions", () => ({
	completeEnrollment: vi.fn(),
}));

import { EnrollmentClient } from "@/app/totp/enroll/[token]/ui";

const defaultProps = {
	token: "test-token",
	secret: "JBSWY3DPEHPK3PXP",
	otpAuthUri: "otpauth://totp/test",
	qrCodeDataUrl: "data:image/png;base64,abc",
};

function renderWithState(state: EnrollmentState, isPending = false) {
	mocks.actionState = state;
	mocks.isPending = isPending;
	return render(<EnrollmentClient {...defaultProps} />);
}

describe("EnrollmentClient", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.actionState = { status: "idle" };
		mocks.isPending = false;
	});

	afterEach(() => {
		cleanup();
	});

	it("renders form with enabled button in idle state", () => {
		renderWithState({ status: "idle" });

		const button = screen.getByRole("button", {
			name: "Enable TOTP",
		}) as HTMLButtonElement;
		expect(button.disabled).toBe(false);
		expect(screen.queryByRole("alert")).toBeNull();
	});

	it("disables button while submission is pending", () => {
		renderWithState({ status: "idle" }, true);

		const button = screen.getByRole("button", {
			name: "Enable TOTP",
		}) as HTMLButtonElement;
		expect(button.disabled).toBe(true);
	});

	it("disables button on success state", () => {
		renderWithState({ status: "success" });

		const button = screen.getByRole("button", {
			name: "Enable TOTP",
		}) as HTMLButtonElement;
		expect(button.disabled).toBe(true);
	});

	it("redirects to /admin on success", () => {
		renderWithState({ status: "success" });

		expect(mocks.push).toHaveBeenCalledWith("/admin");
		expect(mocks.refresh).toHaveBeenCalled();
	});

	it.each([
		["invalid", "Invalid code format. Please check and try again."],
		["auth_failed", "Password confirmation failed."],
		["totp_invalid", "Invalid authenticator code."],
		["update_failed", "Enrollment failed. Please try again."],
		["failed", "Enrollment failed. Please try again."],
	] as const)("displays inline error for %s status", (status, expectedMessage) => {
		renderWithState({ status });

		const alert = screen.getByRole("alert");
		expect(alert.textContent).toBe(expectedMessage);
	});

	it("does not show error in idle state", () => {
		renderWithState({ status: "idle" });

		expect(screen.queryByRole("alert")).toBeNull();
	});

	it("does not show error in success state", () => {
		renderWithState({ status: "success" });

		expect(screen.queryByRole("alert")).toBeNull();
	});
});
