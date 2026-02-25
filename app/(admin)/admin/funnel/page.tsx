import { Suspense } from "react";
import { withAdminPermission } from "@/app/(admin)/admin/shared/with-admin-permission";
import { FunnelPage } from "@/components/admin/funnel/funnel-page";
import { PERMISSION_KEYS } from "@/modules/admin";

export default function Page() {
	return (
		<Suspense fallback={<div className="animate-pulse p-4">Loading...</div>}>
			<AdminFunnelPage />
		</Suspense>
	);
}

const AdminFunnelPage = withAdminPermission({
	permissionKey: PERMISSION_KEYS.SUBSCRIPTIONS_READ,
	Component: FunnelPage,
});
