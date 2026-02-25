import type { LanguageModelV2 } from "@ai-sdk/provider";

export function createMockModel(): LanguageModelV2 {
	return {
		specificationVersion: "v1",
		provider: "mock",
		modelId: "mock-model",
		defaultObjectGenerationMode: "tool",
		supportsImageUrls: false,
		supportsStructuredOutputs: false,
		doGenerate: async () => ({
			rawCall: { rawPrompt: null, rawSettings: {} },
			finishReason: "stop" as const,
			usage: { promptTokens: 10, completionTokens: 20 },
			text: "Hello, world!",
			warnings: [],
		}),
		doStream: async () => ({
			stream: new ReadableStream({
				start(controller) {
					controller.enqueue({
						type: "text-delta",
						textDelta: "Mock response",
					});
					controller.close();
				},
			}),
			rawCall: { rawPrompt: null, rawSettings: {} },
		}),
	} as unknown as LanguageModelV2;
}

export const chatModel = createMockModel();
export const haiku = createMockModel();
export const titleModel = createMockModel();
export const artifactModel = createMockModel();
