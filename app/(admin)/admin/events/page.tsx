import { redirect } from "next/navigation";
import { Suspense } from "react";
import { auth } from "@/app/(auth)/auth";
import { getAdminUseCases } from "@/app/composition/admin";
import { getEventsUseCases } from "@/app/composition/events";
import {
	EventsPage,
	EventsPageSkeleton,
} from "@/components/admin/events/events-page";
import { PERMISSION_KEYS } from "@/modules/admin";
import { asUserId } from "@/modules/kernel/domain";

export default function Page() {
	return (
		<Suspense fallback={<EventsPageSkeleton />}>
			<AdminEventsPage />
		</Suspense>
	);
}

async function AdminEventsPage() {
	const session = await auth();
	if (!session?.user?.id) {
		redirect("/login");
	}

	const adminUseCases = getAdminUseCases();
	const actorUserId = asUserId(session.user.id);
	await adminUseCases.assertPermission({
		actorUserId,
		permissionKey: PERMISSION_KEYS.EVENTS_READ,
		scope: { scopeType: "global" },
	});

	const eventsUseCases = getEventsUseCases();
	const adminEvents = await eventsUseCases.listAdminEvents();

	return <EventsPage events={adminEvents} />;
}
