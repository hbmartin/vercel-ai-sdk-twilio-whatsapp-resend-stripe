import { generateText } from "ai";
import { describe, expect, it } from "vitest";
import {
	createScriptedLanguageModel,
	createTextResult,
	createToolCallResult,
} from "@/tests/support/mock-llm-harness";

describe("mock llm harness", () => {
	it("uses scripted provider/model defaults and produces assistant text", async () => {
		const harness = createScriptedLanguageModel({
			steps: [
				{
					label: "assistant-text",
					result: createTextResult("Hello from scripted model"),
				},
			],
		});

		const result = await generateText({
			model: harness.model,
			prompt: "say hello",
		});

		expect(result.text).toBe("Hello from scripted model");
		harness.assertComplete();
	});

	it("serializes tool-call input as JSON", () => {
		const result = createToolCallResult({
			toolCallId: "tool-1",
			toolName: "completeOnboarding",
			input: { foo: "bar", count: 1 },
		});

		expect(result.content).toEqual([
			{
				type: "tool-call",
				toolCallId: "tool-1",
				toolName: "completeOnboarding",
				input: '{"foo":"bar","count":1}',
			},
		]);
	});

	it("reports remaining labels when scripted steps are not consumed", () => {
		const harness = createScriptedLanguageModel({
			steps: [
				{ label: "step-one", result: createTextResult("one") },
				{ label: "step-two", result: createTextResult("two") },
			],
		});

		expect(() => harness.assertComplete()).toThrowError(
			"Unconsumed scripted language-model steps: step-one, step-two",
		);
	});

	it("throws when model receives extra generate calls", async () => {
		const harness = createScriptedLanguageModel({
			steps: [{ label: "only-step", result: createTextResult("done") }],
		});

		await generateText({ model: harness.model, prompt: "first" });

		await expect(
			generateText({ model: harness.model, prompt: "unexpected second" }),
		).rejects.toThrowError("Received unexpected language-model call");
	});
});
