"use client";

import { HelpCircle, Smartphone } from "lucide-react";
import { useRouter } from "next/navigation";
import { SparklesIcon, UserIcon } from "@/components/icons";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import type { UserWithChatStats } from "@/modules/admin/application/ports/admin-messages-repository";
import type { MessageSourceLabel } from "@/modules/kernel/domain";
import { formatRelativeTime } from "@/modules/kernel/time/format-relative-time";

interface MessagesPageProps {
	users: UserWithChatStats[];
}

export function MessagesPage({ users }: MessagesPageProps) {
	const router = useRouter();

	const handleRowClick = (chatId: string) => {
		router.push(`/admin/messages/${chatId}`);
	};

	const handleRowKeyDown = (e: React.KeyboardEvent, chatId: string) => {
		if (e.key === "Enter" || e.key === " ") {
			e.preventDefault();
			handleRowClick(chatId);
		}
	};

	const getSourceIcon = (source: MessageSourceLabel | undefined) => {
		switch (source) {
			case "admin":
				return <UserIcon />;
			case "ai":
				return <SparklesIcon />;
			case "sms":
			case "whatsapp":
				return <Smartphone className="size-4" />;
			default:
				return <HelpCircle className="size-4" />;
		}
	};

	if (users.length === 0) {
		return (
			<div className="rounded-md border p-8 text-center text-muted-foreground">
				No users with messages found
			</div>
		);
	}

	return (
		<Table>
			<TableHeader>
				<TableRow>
					<TableHead>User</TableHead>
					<TableHead>Last Message</TableHead>
				</TableRow>
			</TableHeader>
			<TableBody>
				{users.map((user) => (
					<TableRow
						className="cursor-pointer focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
						key={user.user.id}
						onClick={() => handleRowClick(user.lastMessageChatId)}
						onKeyDown={(e) => handleRowKeyDown(e, user.lastMessageChatId)}
						role="button"
						tabIndex={0}
					>
						<TableCell>
							<div className="flex flex-col">
								<span className="font-medium">{user.user.name}</span>
								<span className="text-muted-foreground text-sm">
									{user.user.phone}
								</span>
							</div>
						</TableCell>
						<TableCell>
							<div className="flex flex-col">
								<span className="truncate">
									{user.lastMessageText || "No messages"}
								</span>
								<span className="flex items-center gap-1 text-muted-foreground text-sm">
									{getSourceIcon(user.lastMessageSource)}
									{formatRelativeTime(user.lastMessageAt)}
								</span>
							</div>
						</TableCell>
					</TableRow>
				))}
			</TableBody>
		</Table>
	);
}
