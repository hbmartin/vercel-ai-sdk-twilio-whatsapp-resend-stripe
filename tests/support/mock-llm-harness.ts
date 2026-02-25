import type {
	LanguageModelV3CallOptions,
	LanguageModelV3GenerateResult,
} from "@ai-sdk/provider";
import { MockLanguageModelV3 } from "ai/test";

interface ScriptedModelStep {
	label: string;
	assert?: (options: LanguageModelV3CallOptions) => void;
	result: LanguageModelV3GenerateResult;
}

function createUsage() {
	return {
		inputTokens: {
			total: 10,
			noCache: 10,
			cacheRead: 0,
			cacheWrite: 0,
		},
		outputTokens: {
			total: 10,
			text: 10,
			reasoning: 0,
		},
	};
}

export function createTextResult(text: string): LanguageModelV3GenerateResult {
	return {
		content: [{ type: "text", text }],
		finishReason: { unified: "stop", raw: "stop" },
		usage: createUsage(),
		warnings: [],
	};
}

export function createToolCallResult(params: {
	toolCallId: string;
	toolName: string;
	input: Record<string, unknown>;
}): LanguageModelV3GenerateResult {
	return {
		content: [
			{
				type: "tool-call",
				toolCallId: params.toolCallId,
				toolName: params.toolName,
				input: JSON.stringify(params.input),
			},
		],
		finishReason: { unified: "tool-calls", raw: "tool-calls" },
		usage: createUsage(),
		warnings: [],
	};
}

export function createScriptedLanguageModel(params: {
	steps: ScriptedModelStep[];
	provider?: string;
	modelId?: string;
}): {
	model: MockLanguageModelV3;
	assertComplete: () => void;
} {
	const pending = [...params.steps];
	const model = new MockLanguageModelV3({
		provider: params.provider ?? "scripted-provider",
		modelId: params.modelId ?? "scripted-chat-model",
		doGenerate: async (options) => {
			const step = pending.shift();
			if (!step) {
				throw new Error("Received unexpected language-model call");
			}
			step.assert?.(options);
			return step.result;
		},
	});

	return {
		model,
		assertComplete: () => {
			if (pending.length === 0) {
				return;
			}
			throw new Error(
				`Unconsumed scripted language-model steps: ${pending
					.map((step) => step.label)
					.join(", ")}`,
			);
		},
	};
}
