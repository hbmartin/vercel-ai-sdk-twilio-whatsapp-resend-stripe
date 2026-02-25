"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useCallback, useState } from "react";
import { AdminChat } from "@/components/admin/messages/admin-chat";
import { AdminOverrideToggle } from "@/components/admin/messages/admin-override-toggle";
import { TemplateSendDropdown } from "@/components/admin/messages/template-send-dropdown";
import { Chat } from "@/components/chat";
import { Button } from "@/components/ui/button";
import type { ChatMessage } from "@/modules/chats/domain";
import type { ChatId } from "@/modules/kernel/domain";
import type { User } from "@/modules/users/domain";

function getLatestUserMessageTimestamp(messages: ChatMessage[]): Date | null {
	// Iterate backwards to find the last user message efficiently,
	// as messages are in chronological order.
	for (let i = messages.length - 1; i >= 0; i--) {
		const message = messages[i];
		if (message !== undefined && message.role === "user") {
			const createdAt = message.metadata?.createdAt;
			if (!createdAt) {
				return null;
			}
			return new Date(createdAt);
		}
	}
	return null;
}

interface AdminOverrideStatus {
	adminId: string;
	adminEmail: string;
	chatId: string;
	activatedAt: number;
}

interface UserMessagesPageProps {
	user: User;
	selectedChatId: ChatId;
	initialMessages: ChatMessage[];
	adminId?: string;
	canWriteMessages?: boolean;
	canWriteTemplates?: boolean;
	initialOverrideStatus?: AdminOverrideStatus | null;
}

export function UserMessagesPage({
	user,
	selectedChatId,
	initialMessages,
	adminId,
	canWriteMessages = false,
	canWriteTemplates = false,
	initialOverrideStatus = null,
}: UserMessagesPageProps) {
	const [isOverrideActive, setIsOverrideActive] = useState(
		initialOverrideStatus?.adminId === adminId,
	);

	const [latestUserMessageTimestamp, setLatestUserMessageTimestamp] = useState(
		() => getLatestUserMessageTimestamp(initialMessages),
	);

	const handleOverrideChange = useCallback((isActive: boolean) => {
		setIsOverrideActive(isActive);
	}, []);

	const handleNewMessages = useCallback((messages: ChatMessage[]) => {
		const timestamp = getLatestUserMessageTimestamp(messages);
		if (timestamp) {
			setLatestUserMessageTimestamp(timestamp);
		}
	}, []);

	const renderContent = () => {
		if (selectedChatId) {
			// When override is active, use AdminChat which sends via Twilio
			// Otherwise, use read-only Chat for viewing messages
			if (isOverrideActive) {
				return (
					<div className="min-h-0 flex-1">
						<AdminChat
							chatId={selectedChatId}
							initialMessages={initialMessages}
							onNewMessages={handleNewMessages}
						/>
					</div>
				);
			}

			return (
				<div className="min-h-0 flex-1">
					<Chat
						autoResume={false}
						id={selectedChatId}
						initialMessages={initialMessages}
						isReadonly={true}
						onNewMessages={handleNewMessages}
					/>
				</div>
			);
		}

		return (
			<div className="flex flex-1 items-center justify-center">
				<div className="text-center text-muted-foreground">
					<p>Select a chat to view messages</p>
				</div>
			</div>
		);
	};

	return (
		<div className="flex h-[calc(100vh-8rem)] flex-col">
			<div className="flex items-center gap-4 border-b pb-4">
				<Link href="/admin/messages">
					<Button size="sm" type="button" variant="ghost">
						<ArrowLeft className="mr-2 h-4 w-4" />
						Back
					</Button>
				</Link>
				<div className="flex-1">
					<h2 className="font-semibold text-lg">{user.email}</h2>
					<p className="text-muted-foreground text-sm">{user.phone}</p>
				</div>
				{canWriteTemplates && user.phone && (
					<TemplateSendDropdown userEmail={user.email} userPhone={user.phone} />
				)}
			</div>

			{selectedChatId && adminId && (
				<AdminOverrideToggle
					adminId={adminId}
					canWriteMessages={canWriteMessages}
					chatId={selectedChatId}
					initialOverrideStatus={initialOverrideStatus}
					latestUserMessageTimestamp={latestUserMessageTimestamp}
					onOverrideChange={handleOverrideChange}
				/>
			)}

			{renderContent()}
		</div>
	);
}
