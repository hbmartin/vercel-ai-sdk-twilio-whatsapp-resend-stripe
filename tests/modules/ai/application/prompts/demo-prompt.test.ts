import { describe, expect, it } from "vitest";
import { DEMO_SYSTEM_PROMPT } from "@/modules/ai";

describe("DEMO_SYSTEM_PROMPT", () => {
	it("is a non-empty string", () => {
		expect(DEMO_SYSTEM_PROMPT.length).toBeGreaterThan(0);
	});
});
