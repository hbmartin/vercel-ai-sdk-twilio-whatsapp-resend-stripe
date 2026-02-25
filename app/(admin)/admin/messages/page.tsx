import { redirect } from "next/navigation";
import { Suspense } from "react";
import { auth } from "@/app/(auth)/auth";
import { getAdminUseCases } from "@/app/composition/admin";
import { MessagesPage } from "@/components/admin/messages/messages-page";
import { ADMIN_PAGE_SIZE, PERMISSION_KEYS } from "@/modules/admin";
import { asUserId } from "@/modules/kernel/domain";

export default function Page() {
	return (
		<Suspense fallback={<div className="animate-pulse p-4">Loading...</div>}>
			<AdminMessagesPage />
		</Suspense>
	);
}

async function AdminMessagesPage() {
	const session = await auth();
	if (!session?.user?.id) {
		redirect("/login");
	}

	const adminUseCases = getAdminUseCases();

	await adminUseCases.assertPermission({
		actorUserId: asUserId(session.user.id),
		permissionKey: PERMISSION_KEYS.MESSAGES_READ,
		scope: { scopeType: "global" },
	});

	const result = await adminUseCases.listUsersWithMessages({
		actorUserId: asUserId(session.user.id),
		page: 1,
		limit: ADMIN_PAGE_SIZE,
	});

	return <MessagesPage users={result.users} />;
}
