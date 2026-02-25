import { Suspense } from "react";
import { withAdminPermission } from "@/app/(admin)/admin/shared/with-admin-permission";
import { InvitesPage } from "@/components/admin/invites/invites-page";
import { PERMISSION_KEYS } from "@/modules/admin";
import { DEFAULT_TRIAL_DAYS } from "@/modules/memberships/config/defaults";
import { getMembershipConfig } from "@/modules/memberships/config/server";

export default function Page() {
	const defaultTrialDays = (() => {
		try {
			return getMembershipConfig().trialDays;
		} catch {
			return DEFAULT_TRIAL_DAYS;
		}
	})();

	return (
		<Suspense fallback={<div className="animate-pulse p-4">Loading...</div>}>
			<AdminInvitesPage defaultTrialDays={defaultTrialDays} />
		</Suspense>
	);
}

const AdminInvitesPage = withAdminPermission<{ defaultTrialDays: number }>({
	permissionKey: PERMISSION_KEYS.INVITES_READ,
	Component: InvitesPage,
});
