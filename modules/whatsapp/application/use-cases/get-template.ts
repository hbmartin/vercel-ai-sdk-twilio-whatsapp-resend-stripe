/**
 * Get Template Use Case
 *
 * Retrieves a single template by SID with full details.
 */

import type { ContentSid, Template } from "../../domain";
import { TemplateNotFoundError } from "../../domain";
import type { ContentTemplatePort } from "../ports/content-template-port";

export namespace GetTemplate {
	export interface Params {
		sid: ContentSid;
	}

	export interface Dependencies {
		templatePort: ContentTemplatePort;
	}

	export type Result = Template;
}

/**
 * Creates a get template use case.
 */
export function createGetTemplate(dependencies: GetTemplate.Dependencies) {
	const { templatePort } = dependencies;

	return async function getTemplate(
		params: GetTemplate.Params,
	): Promise<GetTemplate.Result> {
		const template = await templatePort.getTemplate(params.sid);

		if (!template) {
			throw new TemplateNotFoundError(params.sid);
		}

		return template;
	};
}
