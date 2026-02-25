import { redirect } from "next/navigation";
import { Suspense } from "react";
import { auth } from "@/app/(auth)/auth";
import { getAdminUseCases } from "@/app/composition/admin";
import { AccessPage } from "@/components/admin/access/access-page";
import { ADMIN_PAGE_SIZE, PERMISSION_KEYS } from "@/modules/admin";
import { asUserId } from "@/modules/kernel/domain";
import {
	createParamsAdapter,
	parsePaginationParams,
} from "@/modules/kernel/transport/pagination";

interface SearchParams {
	page?: string;
	search?: string;
}

export default function Page({
	searchParams,
}: {
	searchParams: Promise<SearchParams>;
}) {
	return (
		<Suspense fallback={<div className="animate-pulse p-4">Loading...</div>}>
			<AdminAccessPage searchParams={searchParams} />
		</Suspense>
	);
}

async function AdminAccessPage({
	searchParams,
}: {
	searchParams: Promise<SearchParams>;
}) {
	const session = await auth();
	if (!session?.user?.id) {
		redirect("/login");
	}

	const params = await searchParams;
	const { page, limit, search } = parsePaginationParams(
		createParamsAdapter(params),
		{ defaultLimit: ADMIN_PAGE_SIZE },
	);

	const adminUseCases = getAdminUseCases();

	await adminUseCases.assertPermission({
		actorUserId: asUserId(session.user.id),
		permissionKey: PERMISSION_KEYS.ACCESS_READ,
		scope: { scopeType: "global" },
	});

	const accessResult = await adminUseCases.listAccessUsers({
		actorUserId: asUserId(session.user.id),
		page,
		limit,
		...(search && { search }),
	});

	return (
		<AccessPage
			initialPage={page}
			initialSearch={search}
			initialUsers={accessResult.users}
			permissionsData={accessResult.permissions}
		/>
	);
}
