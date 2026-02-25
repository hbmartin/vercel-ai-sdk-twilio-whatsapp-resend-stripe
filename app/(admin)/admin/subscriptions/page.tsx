import { Suspense } from "react";
import { withAdminPermission } from "@/app/(admin)/admin/shared/with-admin-permission";
import { SubscriptionsPage } from "@/components/admin/subscriptions/subscriptions-page";
import { PERMISSION_KEYS } from "@/modules/admin";

export default function Page() {
	return (
		<Suspense fallback={<div className="animate-pulse p-4">Loading...</div>}>
			<AdminSubscriptionsPage />
		</Suspense>
	);
}

const AdminSubscriptionsPage = withAdminPermission({
	permissionKey: PERMISSION_KEYS.SUBSCRIPTIONS_READ,
	Component: SubscriptionsPage,
});
