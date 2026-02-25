import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TotpEnrollmentContent } from "@/app/totp/enroll/[token]/page";

const mocks = vi.hoisted(() => ({
	notFound: vi.fn(() => {
		throw new Error("not-found");
	}),
	getEnrollmentState: vi.fn(),
	buildTotpUri: vi.fn(),
}));

vi.mock("next/navigation", () => ({
	notFound: mocks.notFound,
}));

vi.mock("@/app/(auth)/totp", () => ({
	getEnrollmentState: mocks.getEnrollmentState,
	buildTotpUri: mocks.buildTotpUri,
}));

vi.mock("@/app/totp/enroll/[token]/ui", () => ({
	EnrollmentClient: (params: {
		token: string;
		secret: string;
		otpAuthUri: string;
	}) => (
		<div data-testid="enrollment-client">
			<span>{params.token}</span>
			<span>{params.secret}</span>
			<span>{params.otpAuthUri}</span>
		</div>
	),
}));

describe("TotpEnrollmentContent", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("renders enrollment UI when token state exists", async () => {
		mocks.getEnrollmentState.mockResolvedValue({
			userId: "user-1",
			email: "user@example.com",
			secret: "secret-value",
		});
		mocks.buildTotpUri.mockReturnValue("otpauth://totp/test-uri");

		const view = await TotpEnrollmentContent({
			params: Promise.resolve({ token: "enroll-token" }),
		});

		render(view);

		expect(mocks.getEnrollmentState).toHaveBeenCalledWith("enroll-token");
		expect(mocks.buildTotpUri).toHaveBeenCalledWith({
			email: "user@example.com",
			secret: "secret-value",
		});
		expect(screen.getByText("enroll-token")).toBeTruthy();
		expect(screen.getByText("secret-value")).toBeTruthy();
		expect(screen.getByText("otpauth://totp/test-uri")).toBeTruthy();
	});

	it("throws notFound when enrollment token cannot be resolved", async () => {
		mocks.getEnrollmentState.mockResolvedValue(null);

		await expect(
			TotpEnrollmentContent({
				params: Promise.resolve({ token: "missing-token" }),
			}),
		).rejects.toThrow("not-found");

		expect(mocks.notFound).toHaveBeenCalled();
		expect(mocks.buildTotpUri).not.toHaveBeenCalled();
	});
});
