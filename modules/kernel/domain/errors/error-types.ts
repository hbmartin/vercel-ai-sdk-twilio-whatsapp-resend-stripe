export const ERROR_TYPES = [
	"bad_request",
	"unauthorized",
	"forbidden",
	"not_found",
	"rate_limit",
	"offline",
	"fetch_error",
	"server_error",
] as const;

export type ErrorType = (typeof ERROR_TYPES)[number];

export const ERROR_SURFACES = [
	"chat",
	"auth",
	"api",
	"stream",
	"database",
	"history",
	"vote",
	"document",
	"suggestions",
	"activate_gateway",
] as const;

export type Surface = (typeof ERROR_SURFACES)[number];

export type ErrorCode = `${ErrorType}:${Surface}`;

const ERROR_TYPE_SET = new Set<string>(ERROR_TYPES);
const ERROR_SURFACE_SET = new Set<string>(ERROR_SURFACES);

export function isErrorCode(value: string): value is ErrorCode {
	const parts = value.split(":");
	if (parts.length !== 2) {
		return false;
	}
	const type = parts[0];
	const surface = parts[1];
	return (
		type !== undefined &&
		surface !== undefined &&
		ERROR_TYPE_SET.has(type) &&
		ERROR_SURFACE_SET.has(surface)
	);
}

/** Surfaces that should log errors instead of exposing details in response */
export const LOG_ONLY_SURFACES: ReadonlySet<Surface> = new Set(["database"]);

export function getStatusCodeByType(type: ErrorType): number {
	switch (type) {
		case "bad_request":
			return 400;
		case "unauthorized":
			return 401;
		case "forbidden":
			return 403;
		case "not_found":
			return 404;
		case "rate_limit":
			return 429;
		case "fetch_error":
			return 503;
		case "server_error":
			return 500;
		default:
			return 500;
	}
}

/**
 * Maps HTTP status codes to ErrorType values.
 * Inverse of getStatusCodeByType for client-side error handling.
 */
export function getErrorTypeByStatusCode(status: number): ErrorType {
	switch (status) {
		case 400:
			return "bad_request";
		case 401:
			return "unauthorized";
		case 403:
			return "forbidden";
		case 404:
			return "not_found";
		case 429:
			return "rate_limit";
		case 503:
			return "fetch_error";
		case 500:
			return "server_error";
		default:
			return "fetch_error";
	}
}

export function getMessageByErrorCode(errorCode: ErrorCode): string {
	if (errorCode.includes("database")) {
		return "An error occurred while executing a database query.";
	}

	switch (errorCode) {
		case "bad_request:api":
			return "The request couldn't be processed. Please check your input and try again.";

		case "bad_request:activate_gateway":
			return "AI Gateway requires a valid credit card on file to service requests. Please visit https://vercel.com/d?to=%2F%5Bteam%5D%2F%7E%2Fai%3Fmodal%3Dadd-credit-card to add a card and unlock your free credits.";

		case "unauthorized:auth":
			return "You need to sign in before continuing.";
		case "forbidden:auth":
			return "Your account does not have access to this feature.";

		case "rate_limit:chat":
			return "You have exceeded your maximum number of messages for the day. Please try again later.";
		case "not_found:chat":
			return "The requested chat was not found. Please check the chat ID and try again.";
		case "forbidden:chat":
			return "This chat belongs to another user. Please check the chat ID and try again.";
		case "unauthorized:chat":
			return "You need to sign in to view this chat. Please sign in and try again.";
		case "offline:chat":
			return "We're having trouble sending your message. Please check your internet connection and try again.";
		case "offline:api":
			return "Unable to connect. Please check your internet connection and try again.";

		case "not_found:document":
			return "The requested document was not found. Please check the document ID and try again.";
		case "forbidden:document":
			return "This document belongs to another user. Please check the document ID and try again.";
		case "unauthorized:document":
			return "You need to sign in to view this document. Please sign in and try again.";
		case "bad_request:document":
			return "The request to create or update the document was invalid. Please check your input and try again.";

		default:
			return "Something went wrong. Please try again later.";
	}
}
