import { redirect } from "next/navigation";
import { Suspense } from "react";
import { auth } from "@/app/(auth)/auth";
import { getAdminUseCases } from "@/app/composition/admin";
import { getTwilioAlertsUseCases } from "@/app/composition/whatsapp";
import { TwilioAlertsPage } from "@/components/admin/twilio-alerts/twilio-alerts-page";
import { PERMISSION_KEYS } from "@/modules/admin";
import { asUserId } from "@/modules/kernel/domain";

const DEFAULT_LIMIT = 50;

export default function Page() {
	return (
		<Suspense fallback={<div className="animate-pulse p-4">Loading...</div>}>
			<AdminTwilioAlertsPage />
		</Suspense>
	);
}

async function AdminTwilioAlertsPage() {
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

	const alertsUseCases = getTwilioAlertsUseCases();
	const [eventsResult, summary] = await Promise.all([
		alertsUseCases.listDebuggerEvents({ limit: DEFAULT_LIMIT }),
		alertsUseCases.getDeliveryStatusSummary(),
	]);

	return (
		<TwilioAlertsPage
			initialEvents={eventsResult.events}
			initialSummary={summary}
		/>
	);
}
