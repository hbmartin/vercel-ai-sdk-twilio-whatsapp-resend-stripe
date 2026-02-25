import { auth } from "@/app/(auth)/auth";
import { getAdminUseCases } from "@/app/composition/admin";
import { PERMISSION_KEYS } from "@/modules/admin";
import { convertToUIMessages } from "@/modules/chats";
import {
	asChatId,
	asUserId,
	createAppErrorFromCode,
} from "@/modules/kernel/domain";
import { assertSameOrigin } from "@/modules/kernel/transport/csrf";
import { handleHttpErrors } from "@/modules/kernel/transport/http-error-handler";

const adminUseCases = getAdminUseCases();
const encoder = new TextEncoder();
const STREAM_REVALIDATE_MS = 3000;

export const maxDuration = 300;

interface RouteContext {
	params: Promise<{ chatId: string }>;
}

interface StreamState {
	activeTimeout?: NodeJS.Timeout;
	isClosed: boolean;
	previousSnapshot: string;
	detachAbortSignal?: () => void;
}

interface StreamParams {
	request: Request;
	chatId: ReturnType<typeof asChatId>;
	actorUserId: ReturnType<typeof asUserId>;
}

function createStreamEvent(params: {
	messages: ReturnType<typeof convertToUIMessages>;
}): string {
	return `data: ${JSON.stringify({ type: "data-admin-messages", data: params })}\n\n`;
}

async function getMessagesSnapshot(params: {
	chatId: ReturnType<typeof asChatId>;
	actorUserId: ReturnType<typeof asUserId>;
}): Promise<ReturnType<typeof convertToUIMessages>> {
	const result = await adminUseCases.getAdminChatMessages({
		actorUserId: params.actorUserId,
		chatId: params.chatId,
	});

	return convertToUIMessages(result.messages);
}

function stopStream(state: StreamState): void {
	state.isClosed = true;
	if (state.activeTimeout) {
		clearTimeout(state.activeTimeout);
		state.activeTimeout = undefined;
	}
	state.detachAbortSignal?.();
	state.detachAbortSignal = undefined;
}

function scheduleNextSnapshot(params: {
	state: StreamState;
	runSnapshotPush: () => Promise<void>;
	closeStreamWithError: (error: unknown) => void;
}): void {
	if (params.state.isClosed) {
		return;
	}

	params.state.activeTimeout = setTimeout(() => {
		params
			.runSnapshotPush()
			.then(() => {
				scheduleNextSnapshot(params);
			})
			.catch((error) => {
				params.closeStreamWithError(error);
			});
	}, STREAM_REVALIDATE_MS);
}

function createAdminMessageStream(
	params: StreamParams,
): ReadableStream<Uint8Array> {
	const state: StreamState = {
		isClosed: false,
		previousSnapshot: "",
	};

	return new ReadableStream<Uint8Array>({
		start(controller) {
			const closeStream = (): void => {
				stopStream(state);
			};
			const closeStreamWithError = (error: unknown): void => {
				if (state.isClosed) {
					return;
				}
				closeStream();
				controller.error(error);
			};
			const runSnapshotPush = async (): Promise<void> => {
				if (state.isClosed) {
					return;
				}
				const messages = await getMessagesSnapshot({
					chatId: params.chatId,
					actorUserId: params.actorUserId,
				});
				const snapshot = JSON.stringify(messages);
				if (state.isClosed || snapshot === state.previousSnapshot) {
					return;
				}
				state.previousSnapshot = snapshot;
				controller.enqueue(encoder.encode(createStreamEvent({ messages })));
			};

			runSnapshotPush()
				.then(() => {
					scheduleNextSnapshot({
						state,
						runSnapshotPush,
						closeStreamWithError,
					});
				})
				.catch((error) => {
					closeStreamWithError(error);
				});

			const abortStream = (): void => {
				closeStream();
			};
			params.request.signal.addEventListener("abort", abortStream, {
				once: true,
			});
			state.detachAbortSignal = () => {
				params.request.signal.removeEventListener("abort", abortStream);
			};
		},
		cancel() {
			stopStream(state);
		},
	});
}

function createStreamHeaders(): HeadersInit {
	return {
		"Content-Type": "text/event-stream",
		"Cache-Control": "no-store, no-cache, must-revalidate, private",
		Pragma: "no-cache",
		Expires: "0",
		Connection: "keep-alive",
		"X-Accel-Buffering": "no",
		"x-vercel-ai-ui-message-stream": "v1",
	};
}

export function GET(
	request: Request,
	context: RouteContext,
): Promise<Response> {
	return handleHttpErrors(async () => {
		const session = await auth();
		if (!session?.user?.id) {
			throw createAppErrorFromCode("unauthorized:api");
		}

		const actorUserId = asUserId(session.user.id);
		const { chatId: rawChatId } = await context.params;
		const chatId = asChatId(rawChatId);
		assertSameOrigin(request);

		await adminUseCases.assertPermission({
			actorUserId,
			permissionKey: PERMISSION_KEYS.MESSAGES_READ,
		});

		// TODO: add structured audit logging here (stream.open / stream.close / stream.error)
		// with actorUserId, chatId, and stream lifecycle duration for security monitoring.

		return new Response(
			createAdminMessageStream({
				request,
				chatId,
				actorUserId,
			}),
			{
				headers: createStreamHeaders(),
			},
		);
	});
}
