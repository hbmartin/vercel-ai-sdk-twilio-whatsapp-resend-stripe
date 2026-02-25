import { Suspense } from "react";
import { withAdminPermission } from "@/app/(admin)/admin/shared/with-admin-permission";
import { getEmailStatusUseCases } from "@/app/composition/email";
import { EmailStatusPage } from "@/components/admin/email-status/email-status-page";
import { PERMISSION_KEYS } from "@/modules/admin";

const DEFAULT_LIMIT = 50;

export default function Page() {
	return (
		<Suspense fallback={<div className="animate-pulse p-4">Loading...</div>}>
			<AdminEmailStatusPage />
		</Suspense>
	);
}

const AdminEmailStatusPage = withAdminPermission({
	permissionKey: PERMISSION_KEYS.INTRODUCTIONS_READ,
	async Component() {
		const emailStatusUseCases = getEmailStatusUseCases();
		const [records, summary] = await Promise.all([
			emailStatusUseCases.listRecentEmailStatuses({ limit: DEFAULT_LIMIT }),
			emailStatusUseCases.getEmailStatusSummary(),
		]);
		return (
			<EmailStatusPage initialRecords={records} initialSummary={summary} />
		);
	},
});
