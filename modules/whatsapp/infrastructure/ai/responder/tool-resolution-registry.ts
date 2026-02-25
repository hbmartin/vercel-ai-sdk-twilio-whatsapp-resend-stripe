import type { z } from "zod";
import { assertNever } from "@/modules/kernel/domain";
import { logWhatsAppEvent } from "@/modules/whatsapp/infrastructure/observability";
import type {
	NonEmptyToolResolutions,
	ToolName,
	ToolOutputByName,
	ToolResolutionByName,
	ToolResolutionPayloadByName,
	ToolResolutionResult,
} from "./contracts";

export interface ToolResolutionDescriptor<TName extends ToolName> {
	readonly toolName: TName;
	readonly schema: z.ZodType<ToolOutputByName<TName>>;
	readonly successOutcome: ToolResolutionByName<TName>["outcome"];
	readonly resolve: (
		output: ToolOutputByName<TName>,
	) => ToolResolutionPayloadByName<TName>;
}

type ToolResolutionDescriptorMap = {
	[K in ToolName]: ToolResolutionDescriptor<K>;
};
type ToolResolutionDescriptorByName = ToolResolutionDescriptorMap[ToolName];
interface ToolResult {
	toolName: string;
	output: unknown;
}

function parseDescriptorOutput<TName extends ToolName>(params: {
	toolResult: ToolResult;
	descriptor: ToolResolutionDescriptor<TName>;
}) {
	const parsed = params.descriptor.schema.safeParse(params.toolResult.output);
	if (parsed.success) {
		return parsed.data;
	}
	logWhatsAppEvent("warn", {
		event: "whatsapp.tool.parse_failed",
		direction: "internal",
		details: {
			toolName: params.toolResult.toolName,
			zodErrors: parsed.error.flatten(),
		},
	});
	return undefined;
}

function resolveTypedToolResult<TName extends ToolName>(params: {
	toolResult: ToolResult;
	descriptor: ToolResolutionDescriptor<TName>;
}) {
	const output = parseDescriptorOutput(params);
	if (output === undefined) {
		return null;
	}

	const resolved = params.descriptor.resolve(output);
	return {
		response: resolved.response,
		toolName: params.descriptor.toolName,
		outcome: resolved.outcome,
	};
}

function resolveToolResultWithDescriptor(params: {
	toolResult: ToolResult;
	descriptor: ToolResolutionDescriptorByName;
}): ToolResolutionResult | null {
	switch (params.descriptor.toolName) {
		case "sendPaymentLink":
			return resolveTypedToolResult({
				toolResult: params.toolResult,
				descriptor: params.descriptor,
			});
		case "completeOnboarding":
			return resolveTypedToolResult({
				toolResult: params.toolResult,
				descriptor: params.descriptor,
			});
		case "requestIntro":
			return resolveTypedToolResult({
				toolResult: params.toolResult,
				descriptor: params.descriptor,
			});
		case "lookupIntroRequests":
			return resolveTypedToolResult({
				toolResult: params.toolResult,
				descriptor: params.descriptor,
			});
		case "checkConsentStatus":
			return resolveTypedToolResult({
				toolResult: params.toolResult,
				descriptor: params.descriptor,
			});
		case "respondToConsentRequest":
			return resolveTypedToolResult({
				toolResult: params.toolResult,
				descriptor: params.descriptor,
			});
		case "confirmConnection":
			return resolveTypedToolResult({
				toolResult: params.toolResult,
				descriptor: params.descriptor,
			});
		case "submitIntroFeedback":
			return resolveTypedToolResult({
				toolResult: params.toolResult,
				descriptor: params.descriptor,
			});
		default:
			return assertNever(params.descriptor);
	}
}

export function createToolResolutionRegistry(
	descriptors:
		| ToolResolutionDescriptorMap
		| readonly ToolResolutionDescriptorByName[],
) {
	const descriptorList = Array.isArray(descriptors)
		? descriptors
		: Object.values(descriptors);
	const descriptorsByName = new Map<string, ToolResolutionDescriptorByName>();
	for (const [index, descriptor] of descriptorList.entries()) {
		const existingDescriptor = descriptorsByName.get(descriptor.toolName);
		if (existingDescriptor !== undefined) {
			logWhatsAppEvent("warn", {
				event: "whatsapp.tool.duplicate_descriptor",
				direction: "internal",
				details: {
					toolName: descriptor.toolName,
					duplicateIndex: index,
					keptDescriptorToolName: existingDescriptor.toolName,
				},
			});
			continue;
		}
		descriptorsByName.set(descriptor.toolName, descriptor);
	}

	function resolveResponseFromToolResults(
		toolResults: readonly ToolResult[],
	): NonEmptyToolResolutions | null {
		const resolutions: ToolResolutionResult[] = [];
		for (const toolResult of toolResults) {
			const descriptor = descriptorsByName.get(toolResult.toolName);
			if (!descriptor) {
				continue;
			}
			const resolved = resolveToolResultWithDescriptor({
				toolResult,
				descriptor,
			});
			if (resolved !== null) {
				resolutions.push(resolved);
			}
		}
		const [first, ...rest] = resolutions;
		if (first === undefined) {
			return null;
		}
		return [first, ...rest];
	}

	function isFailedToolResolution(resolution: ToolResolutionResult): boolean {
		const descriptor = descriptorsByName.get(resolution.toolName);
		if (!descriptor) {
			return true;
		}
		return resolution.outcome !== descriptor.successOutcome;
	}

	return { resolveResponseFromToolResults, isFailedToolResolution };
}
