import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/font/google", () => ({
	Cinzel: () => ({ variable: "--font-cinzel" }),
	Raleway: () => ({ variable: "--font-raleway" }),
}));

vi.mock("@/app/root-layout-shell", () => ({
	RootLayoutShell: ({ children }: { children: ReactNode }) => (
		<div data-testid="root-layout-shell">{children}</div>
	),
}));

vi.mock("next-auth/react", () => ({
	SessionProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock("@/modules/branding", () => ({
	brandHomepageUrl: undefined,
	brandName: undefined,
}));

describe("RootLayout", () => {
	it("renders children through the nonce shell", async () => {
		const { default: RootLayout } = await import("@/app/layout");

		const layout = RootLayout({ children: <div>child</div> });
		const body = layout.props.children;
		const suspense = body.props.children;
		const nonceShell = suspense.props.children;

		expect(layout.type).toBe("html");
		expect(body.type).toBe("body");
		expect(nonceShell.props.children.props.children.props.children).toBe(
			"child",
		);
	});
});
