import { AsyncLocalStorage } from "node:async_hooks";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import { generateRequestId } from "./request-id";
import type { RequestContext } from "./types";

const defaultClock: Clock = { now: () => new Date() };

interface RequestContextParams {
	service: string;
	requestId?: string | undefined;
	startTime?: number | undefined;
	userId?: string | undefined;
	chatId?: string | undefined;
	clock?: Clock;
}

interface RequestContextFromRequestParams {
	request: Request;
	service: string;
	startTime?: number | undefined;
	userId?: string | undefined;
	chatId?: string | undefined;
	clock?: Clock;
}

const requestIdHeaderNames = ["x-request-id", "x-vercel-id"];

// AsyncLocalStorage is only available in Node.js runtime
// In browser/edge environments, we use a simple fallback
const asyncLocalStorage = new AsyncLocalStorage<RequestContext>();
let hasWarnedAsyncLocalStorage = false;

function warnAsyncLocalStorageUnavailable(): void {
	if (hasWarnedAsyncLocalStorage) {
		return;
	}
	hasWarnedAsyncLocalStorage = true;
}

/**
 * Get the current request context from AsyncLocalStorage.
 * Returns undefined if called outside of a request context or in browser.
 */
export function getRequestContext(): RequestContext | undefined {
	return asyncLocalStorage?.getStore();
}

/**
 * Execute a function within a request context.
 * The context will be available via getRequestContext() for all
 * synchronous and asynchronous code within the function.
 * In environments without AsyncLocalStorage, just runs the function.
 */
export function runWithContext<T>(context: RequestContext, fn: () => T): T {
	if (asyncLocalStorage) {
		return asyncLocalStorage.run(context, fn);
	}
	warnAsyncLocalStorageUnavailable();
	// Fallback: just run the function without context
	return fn();
}

export function runWithRequestContext<T>(
	params: RequestContextFromRequestParams,
	fn: () => T,
): T {
	const ctx = createRequestContextFromRequest(params);
	return runWithContext(ctx, fn);
}

export function captureRequestContext(): RequestContext | undefined {
	const ctx = getRequestContext();
	if (!ctx) {
		return;
	}
	return { ...ctx };
}

export function runWithCapturedContext<T>(
	context: RequestContext | undefined,
	fn: () => T,
): T {
	if (!context) {
		return fn();
	}
	return runWithContext(context, fn);
}

export function bindRequestContext(
	context?: RequestContext,
): <T>(fn: () => T) => T {
	const capturedContext = context ?? captureRequestContext();
	return <T>(fn: () => T) => runWithCapturedContext(capturedContext, fn);
}

/**
 * Create a new request context with the given parameters.
 */
export function createRequestContext(
	params: RequestContextParams,
): RequestContext {
	const clock = params.clock ?? defaultClock;
	return {
		requestId: params.requestId ?? generateRequestId(clock),
		service: params.service,
		startTime: params.startTime ?? clock.now().getTime(),
		userId: params.userId,
		chatId: params.chatId,
	};
}

export function createRequestContextFromRequest(
	params: RequestContextFromRequestParams,
): RequestContext {
	const requestId = getRequestIdFromHeaders(params.request?.headers);
	const contextParams: RequestContextParams = {
		service: params.service,
		requestId,
		startTime: params.startTime,
		userId: params.userId,
		chatId: params.chatId,
		...(params.clock ? { clock: params.clock } : {}),
	};
	return createRequestContext(contextParams);
}

function getRequestIdFromHeaders(
	headers: Headers | undefined,
): string | undefined {
	if (!headers) {
		return;
	}
	for (const headerName of requestIdHeaderNames) {
		const value = headers.get(headerName);
		if (value) {
			return value;
		}
	}
	return;
}
