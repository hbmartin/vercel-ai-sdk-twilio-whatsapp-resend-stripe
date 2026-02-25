import { afterEach, describe, expect, it } from "vitest";
import { getLocalStorage } from "@/components/shared/browser";

describe("lib/browser/local-storage", () => {
	describe("getLocalStorage", () => {
		afterEach(() => {
			localStorage.clear();
		});

		it("returns parsed JSON from localStorage", () => {
			localStorage.setItem("testKey", JSON.stringify([1, 2, 3]));
			expect(getLocalStorage("testKey")).toEqual([1, 2, 3]);
		});

		it("returns empty array for non-existent key", () => {
			expect(getLocalStorage("nonExistentKey")).toEqual([]);
		});

		it("returns empty array when window is undefined (server-side)", () => {
			const originalWindow = globalThis.window;
			// @ts-expect-error - Temporarily delete window to simulate SSR
			delete globalThis.window;

			try {
				expect(getLocalStorage("anyKey")).toEqual([]);
			} finally {
				globalThis.window = originalWindow;
			}
		});
	});
});
