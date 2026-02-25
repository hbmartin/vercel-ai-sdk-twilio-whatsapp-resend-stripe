import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	connection: vi.fn(),
	headers: vi.fn(),
}));

vi.mock("next/server", () => ({
	connection: mocks.connection,
}));

vi.mock("next/headers", () => ({
	headers: mocks.headers,
}));

vi.mock("next/script", () => ({
	default: ({
		id,
		nonce,
		src,
		strategy,
	}: {
		id: string;
		nonce?: string;
		src: string;
		strategy: string;
	}) => (
		<script
			data-id={id}
			data-nonce={nonce}
			data-src={src}
			data-strategy={strategy}
		/>
	),
}));

vi.mock("next-themes", () => ({
	ThemeProvider: ({
		children,
		nonce,
	}: {
		children: ReactNode;
		nonce?: string;
	}) => (
		<div data-nonce={nonce} data-testid="theme-provider">
			{children}
		</div>
	),
}));

vi.mock("sonner", () => ({
	Toaster: () => <div data-testid="toaster" />,
}));

describe("RootLayoutShell", () => {
	beforeEach(() => {
		mocks.connection.mockReset();
		mocks.headers.mockReset();
		mocks.connection.mockResolvedValue(undefined);
		mocks.headers.mockResolvedValue(
			new Headers({
				"x-nonce": "nonce-123",
			}),
		);
	});

	it("passes request nonce to Script and ThemeProvider", async () => {
		const { RootLayoutShell } = await import("@/app/root-layout-shell");
		const view = await RootLayoutShell({ children: <div>child</div> });
		render(view);

		const script = document.querySelector("[data-id='theme-color-script']");
		expect(script?.getAttribute("data-src")).toBe("/theme-color.js");
		expect(script?.getAttribute("data-strategy")).toBe("beforeInteractive");
		expect(script?.getAttribute("data-nonce")).toBe("nonce-123");
		expect(
			screen.getByTestId("theme-provider").getAttribute("data-nonce"),
		).toBe("nonce-123");
		expect(screen.getByTestId("theme-provider").textContent).toContain("child");
		expect(mocks.connection).toHaveBeenCalledTimes(1);
		expect(mocks.headers).toHaveBeenCalledTimes(1);
	});
});
