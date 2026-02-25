import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { InviteTokenContent, metadata } from "@/app/invite/[token]/page";

const { redirect } = vi.hoisted(() => ({
	redirect: vi.fn(() => {
		throw new Error("redirect");
	}),
}));

vi.mock("next/navigation", () => ({
	redirect,
}));

vi.mock("@/modules/branding/config/shared", () => ({
	brandHomepageUrl: null,
	brandName: "COOLHAUS",
}));

describe("InviteTokenPage", () => {
	beforeEach(() => {
		redirect.mockClear();
	});

	it("sets a branded page title", () => {
		expect(metadata.title).toBe("Invite | COOLHAUS");
	});
	it("redirects to checkout route when no checkout error is present", async () => {
		await expect(
			InviteTokenContent({
				params: Promise.resolve({ token: "a".repeat(48) }),
				searchParams: Promise.resolve({}),
			}),
		).rejects.toThrow("redirect");

		expect(redirect).toHaveBeenCalledWith(`/invite/${"a".repeat(48)}/checkout`);
	});

	it("renders checkout error page when redirect query includes error", async () => {
		const view = await InviteTokenContent({
			params: Promise.resolve({ token: "a".repeat(48) }),
			searchParams: Promise.resolve({ error: "expired" }),
		});

		render(view);

		expect(
			screen.getByText("This invite has expired. Please request a new invite."),
		).toBeTruthy();
		expect(
			screen
				.getByRole("link", { name: "Try checkout again" })
				.getAttribute("href"),
		).toBe(`/invite/${"a".repeat(48)}/checkout`);
		expect(redirect).not.toHaveBeenCalled();
	});
});
