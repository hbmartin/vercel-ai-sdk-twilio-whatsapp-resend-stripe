import { redirect } from "next/navigation";
import { Suspense } from "react";
import { auth } from "@/app/(auth)/auth";
import { getAdminUseCases } from "@/app/composition/admin";
import { getTemplateUseCases } from "@/app/composition/whatsapp";
import { TemplatesPage } from "@/components/admin/templates/templates-page";
import { PERMISSION_KEYS } from "@/modules/admin";
import { asUserId } from "@/modules/kernel/domain";

export default function Page() {
	return (
		<Suspense fallback={<div className="animate-pulse p-4">Loading...</div>}>
			<AdminTemplatesPage />
		</Suspense>
	);
}

async function AdminTemplatesPage() {
	const session = await auth();
	if (!session?.user?.id) {
		redirect("/login");
	}

	const adminUseCases = getAdminUseCases();
	const templateUseCases = getTemplateUseCases();

	await adminUseCases.assertPermission({
		actorUserId: asUserId(session.user.id),
		permissionKey: PERMISSION_KEYS.TEMPLATES_READ,
		scope: { scopeType: "global" },
	});

	const { templates } = await templateUseCases.listTemplates();

	return <TemplatesPage initialTemplates={templates} />;
}
