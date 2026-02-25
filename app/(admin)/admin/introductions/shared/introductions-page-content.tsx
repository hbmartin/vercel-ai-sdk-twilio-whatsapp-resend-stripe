import { redirect } from "next/navigation";
import { auth } from "@/app/(auth)/auth";
import { resolveIntroductionsUseCases } from "@/app/admin/actions/introductions/resolve-use-cases";
import { getAdminUseCases } from "@/app/composition/admin";
import { IntroductionsPage } from "@/components/admin/introductions/introductions-page";
import { hasPermission, PERMISSION_KEYS } from "@/modules/admin";
import {
	INTRODUCTIONS_ADMIN_DATA_SOURCES,
	type IntroductionsAdminDataSource,
} from "@/modules/introductions";
import { asUserId } from "@/modules/kernel/domain";

interface IntroductionsPageContentProps {
	openOnly: boolean;
	requestId?: string;
	dataSource: IntroductionsAdminDataSource;
}

export async function IntroductionsPageContent({
	openOnly,
	requestId,
	dataSource,
}: IntroductionsPageContentProps) {
	const session = await auth();
	if (!session?.user?.id) {
		redirect("/login");
	}

	const adminUserId = asUserId(session.user.id);
	const adminUseCases = getAdminUseCases();

	await adminUseCases.assertPermission({
		actorUserId: adminUserId,
		permissionKey: PERMISSION_KEYS.INTRODUCTIONS_READ,
		scope: { scopeType: "global" },
	});

	const permissions = await adminUseCases.getActorPermissions({
		userId: adminUserId,
	});
	const canWriteIntroductions = hasPermission(
		permissions,
		PERMISSION_KEYS.INTRODUCTIONS_WRITE,
		{ scopeType: "global" },
	);
	const effectiveDataSource =
		dataSource === INTRODUCTIONS_ADMIN_DATA_SOURCES.demo &&
		canWriteIntroductions
			? INTRODUCTIONS_ADMIN_DATA_SOURCES.demo
			: INTRODUCTIONS_ADMIN_DATA_SOURCES.live;
	const { useCases: introductionsUseCases } =
		resolveIntroductionsUseCases(effectiveDataSource);
	const initialRequests = await introductionsUseCases.listIntroductionRequests({
		openOnly,
	});

	return (
		<IntroductionsPage
			canUseDemoMode={canWriteIntroductions}
			canWriteIntroductions={canWriteIntroductions}
			initialDemoMode={
				effectiveDataSource === INTRODUCTIONS_ADMIN_DATA_SOURCES.demo
			}
			initialOpenOnly={openOnly}
			initialRequestId={requestId}
			initialRequests={initialRequests}
		/>
	);
}
