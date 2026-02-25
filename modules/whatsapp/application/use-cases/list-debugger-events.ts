import type { TwilioDebuggerEvent } from "../../domain";
import type { DebuggerEventRepository } from "../ports/debugger-event-repository";

export namespace ListDebuggerEvents {
	export interface Params {
		limit: number;
	}

	export interface Result {
		events: TwilioDebuggerEvent[];
	}
}

export interface ListDebuggerEventsDependencies {
	debuggerEventRepository: DebuggerEventRepository;
}

export function createListDebuggerEvents(
	dependencies: ListDebuggerEventsDependencies,
) {
	return async function listDebuggerEvents(
		params: ListDebuggerEvents.Params,
	): Promise<ListDebuggerEvents.Result> {
		const events = await dependencies.debuggerEventRepository.listRecent({
			limit: params.limit,
		});

		return { events };
	};
}
