export const JSON_UTF8_CONTENT_TYPE = "application/json; charset=utf-8";
export const TEXT_PLAIN_UTF8_CONTENT_TYPE = "text/plain; charset=utf-8";
export const TEXT_XML_UTF8_CONTENT_TYPE = "text/xml; charset=utf-8";

export interface CreateJsonUtf8ResponseParams {
	body: unknown;
	status: number;
	headers?: HeadersInit;
}

export interface CreateTextUtf8ResponseParams {
	body: string;
	status: number;
	contentType:
		| typeof TEXT_PLAIN_UTF8_CONTENT_TYPE
		| typeof TEXT_XML_UTF8_CONTENT_TYPE;
	headers?: HeadersInit;
}

export interface CreateMethodNotAllowedResponseParams {
	allow: readonly string[];
	body?: string;
}

function withContentType(
	headers: HeadersInit | undefined,
	contentType: string,
): Headers {
	const resolvedHeaders = new Headers(headers);
	resolvedHeaders.set("Content-Type", contentType);
	return resolvedHeaders;
}

export function createJsonUtf8Response(
	params: CreateJsonUtf8ResponseParams,
): Response {
	return new Response(JSON.stringify(params.body), {
		status: params.status,
		headers: withContentType(params.headers, JSON_UTF8_CONTENT_TYPE),
	});
}

export function createTextUtf8Response(
	params: CreateTextUtf8ResponseParams,
): Response {
	return new Response(params.body, {
		status: params.status,
		headers: withContentType(params.headers, params.contentType),
	});
}

export function createMethodNotAllowedResponse(
	params: CreateMethodNotAllowedResponseParams,
): Response {
	const allowHeader = params.allow.join(", ");
	return createTextUtf8Response({
		body: params.body ?? "Method Not Allowed",
		status: 405,
		contentType: TEXT_PLAIN_UTF8_CONTENT_TYPE,
		headers: { Allow: allowHeader },
	});
}
