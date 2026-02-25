import {
	ChatSDKError,
	getErrorTypeByStatusCode,
	type Surface,
} from "@/modules/kernel/domain";

async function parseErrorBody(response: Response): Promise<string> {
	try {
		const body = await response.text();
		return body || "Error response body was empty";
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return `Failed to parse error response body: ${message}`;
	}
}

export const fetcher = async (url: string) => {
	const response = await fetchWithErrorHandlers(url, {
		surface: "chat",
	});
	return response.json();
};

interface FetchOptions extends RequestInit {
	surface?: Surface;
}

export async function fetchWithErrorHandlers(
	input: RequestInfo | URL,
	init?: FetchOptions,
): Promise<Response> {
	const { surface = "api", ...fetchInit } = init ?? {};

	try {
		const response = await fetch(input, fetchInit);

		if (!response.ok) {
			const cause = await parseErrorBody(response);
			const errorType = getErrorTypeByStatusCode(response.status);
			throw new ChatSDKError(`${errorType}:${surface}`, cause);
		}

		return response;
	} catch (error: unknown) {
		if (error instanceof ChatSDKError) {
			throw error;
		}

		if (typeof navigator !== "undefined" && !navigator.onLine) {
			// biome-ignore lint/nursery/useErrorCause: error passed as second arg to ChatSDKError which forwards to AppError.cause
			throw new ChatSDKError(`offline:${surface}`, error);
		}

		throw error;
	}
}
