import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { auth } from "@/app/(auth)/auth";
import { getAdminUseCases } from "@/app/composition/admin";
import { UserMessagesPage } from "@/components/admin/messages/user-messages-page";
import { PERMISSION_KEYS } from "@/modules/admin";
import { convertToUIMessages } from "@/modules/chats";
import { asChatId, asUserId, isAppError } from "@/modules/kernel/domain";

interface Params {
	chatId: string;
}

export default function Page({ params }: { params: Promise<Params> }) {
	return (
		<Suspense fallback={<div className="animate-pulse p-4">Loading...</div>}>
			<AdminUserMessagesPage params={params} />
		</Suspense>
	);
}

async function AdminUserMessagesPage({ params }: { params: Promise<Params> }) {
	const session = await auth();
	if (!session?.user?.id) {
		redirect("/login");
	}

	const { chatId: chatIdParam } = await params;
	const chatId = asChatId(chatIdParam);

	const adminUseCases = getAdminUseCases();
	const actorUserId = asUserId(session.user.id);

	// Look up the user who owns this chat (with caching)
	const chatOwner = await adminUseCases.getChatOwner({
		actorUserId,
		chatId,
	});
	if (!chatOwner) {
		return notFound();
	}

	const { id: targetUserId } = chatOwner;

	// Check admin permissions in parallel
	const [messagesPermission, templatesPermission] = await Promise.allSettled([
		adminUseCases.assertPermission({
			actorUserId,
			permissionKey: PERMISSION_KEYS.MESSAGES_WRITE,
			scope: { scopeType: "global" },
		}),
		adminUseCases.assertPermission({
			actorUserId,
			permissionKey: PERMISSION_KEYS.TEMPLATES_WRITE,
			scope: { scopeType: "global" },
		}),
	]);
	const canWriteMessages = messagesPermission.status === "fulfilled";
	const canWriteTemplates = templatesPermission.status === "fulfilled";

	// Get messages for the selected chat
	let chatData: Awaited<ReturnType<typeof adminUseCases.getUserChatMessages>>;
	try {
		chatData = await adminUseCases.getUserChatMessages({
			actorUserId,
			targetUserId,
			chatId,
		});
	} catch (error) {
		if (
			isAppError(error) &&
			(error.code === "not_found:chat" || error.code === "forbidden:chat")
		) {
			return notFound();
		}
		throw error;
	}

	const uiMessages = convertToUIMessages(chatData.messages);

	// Get current override status for this chat (only needed when admin can write)
	const overrideStatus = canWriteMessages
		? await adminUseCases.getAdminOverrideStatus({
				actorUserId,
				chatId,
			})
		: null;

	return (
		<UserMessagesPage
			adminId={session.user.id}
			canWriteMessages={canWriteMessages}
			canWriteTemplates={canWriteTemplates}
			initialMessages={uiMessages}
			initialOverrideStatus={overrideStatus}
			selectedChatId={chatId}
			user={chatOwner}
		/>
	);
}
