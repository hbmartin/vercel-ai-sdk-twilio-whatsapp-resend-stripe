import { describe, expect, it } from "vitest";
import { extractFlow } from "@/modules/whatsapp/infrastructure/twilio/content-types/extractors/flow";

describe("extractFlow", () => {
	it("returns undefined when whatsapp/flows key is missing", () => {
		expect(extractFlow({ "twilio/text": { body: "hi" } })).toBeUndefined();
	});

	it("returns undefined when content fails schema validation", () => {
		expect(extractFlow({ "whatsapp/flows": "not-an-object" })).toBeUndefined();
	});

	it("extracts flow from actions array format", () => {
		const result = extractFlow({
			"whatsapp/flows": {
				body: "Check this flow",
				actions: [
					{
						type: "flow",
						flow_id: "flow_123",
						flow_token: "token_abc",
						title: "Start Flow",
						first_page_id: "page_1",
					},
				],
				media: "https://example.com/img.png",
				subtitle: "A subtitle",
			},
		});

		expect(result).toEqual({
			flowId: "flow_123",
			flowToken: "token_abc",
			buttonText: "Start Flow",
			firstPageId: "page_1",
			mediaUrl: "https://example.com/img.png",
			subtitle: "A subtitle",
		});
	});

	it("extracts flow from actions format without optional fields", () => {
		const result = extractFlow({
			"whatsapp/flows": {
				actions: [
					{
						type: "flow",
						flow_id: "flow_123",
						flow_token: "token_abc",
						title: "Start",
					},
				],
			},
		});

		expect(result).toEqual({
			flowId: "flow_123",
			flowToken: "token_abc",
			buttonText: "Start",
		});
	});

	it("extracts flow from flat data format", () => {
		const result = extractFlow({
			"whatsapp/flows": {
				flowId: "flow_456",
				flowToken: "token_def",
				buttonText: "Open Flow",
				flowFirstPageId: "page_2",
				mediaUrl: "https://example.com/video.mp4",
				subtitle: "Flow subtitle",
			},
		});

		expect(result).toEqual({
			flowId: "flow_456",
			flowToken: "token_def",
			buttonText: "Open Flow",
			firstPageId: "page_2",
			mediaUrl: "https://example.com/video.mp4",
			subtitle: "Flow subtitle",
		});
	});

	it("extracts flow from flat format without optional fields", () => {
		const result = extractFlow({
			"whatsapp/flows": {
				flowId: "flow_789",
				flowToken: "token_ghi",
				buttonText: "Go",
			},
		});

		expect(result).toEqual({
			flowId: "flow_789",
			flowToken: "token_ghi",
			buttonText: "Go",
		});
	});

	it("returns undefined when actions array is empty", () => {
		expect(extractFlow({ "whatsapp/flows": { actions: [] } })).toBeUndefined();
	});

	it("returns undefined when action is missing required fields", () => {
		expect(
			extractFlow({
				"whatsapp/flows": {
					actions: [{ type: "flow", flow_id: "id_only" }],
				},
			}),
		).toBeUndefined();
	});

	it("returns undefined when flat format is missing required fields", () => {
		expect(
			extractFlow({
				"whatsapp/flows": { flowId: "id_only" },
			}),
		).toBeUndefined();
	});

	it("prefers actions format over flat format when both are present", () => {
		const result = extractFlow({
			"whatsapp/flows": {
				actions: [
					{
						flow_id: "action_flow",
						flow_token: "action_token",
						title: "Action Title",
					},
				],
				flowId: "flat_flow",
				flowToken: "flat_token",
				buttonText: "Flat Title",
			},
		});

		expect(result).toEqual({
			flowId: "action_flow",
			flowToken: "action_token",
			buttonText: "Action Title",
		});
	});
});
