import { describe, expect, it } from "vitest";
import type { NonEmptyToolResolutions } from "@/modules/whatsapp/infrastructure/ai/responder/contracts";
import { buildToolFallbackDetails } from "@/modules/whatsapp/infrastructure/ai/responder/observability-contract";

describe("observability-contract", () => {
	it("keeps legacy scalar fields while also exposing all resolutions", () => {
		const toolResolutions: NonEmptyToolResolutions = [
			{
				toolName: "requestIntro",
				outcome: "submitted",
				response: "Intro sent.",
			},
			{
				toolName: "sendPaymentLink",
				outcome: "failure",
				response: "Payment link failed.",
			},
		];

		const details = buildToolFallbackDetails({
			toolResolutions,
			dominantResolution: toolResolutions[1],
			text: "",
			finishReason: "tool-calls",
		});

		expect(details).toEqual({
			toolName: "sendPaymentLink",
			outcome: "failure",
			resolutions: [
				{ toolName: "requestIntro", outcome: "submitted" },
				{ toolName: "sendPaymentLink", outcome: "failure" },
			],
			textWasEmpty: true,
			finishReason: "tool-calls",
		});
	});
});
