import { redirect } from "next/navigation";
import { Suspense } from "react";
import { auth } from "@/app/(auth)/auth";
import { getAdminUseCases } from "@/app/composition/admin";
import { getUserUseCases } from "@/app/composition/users";
import { UsersPage } from "@/components/admin/users/users-page";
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
			<AdminUsersPage searchParams={searchParams} />
		</Suspense>
	);
}

async function AdminUsersPage({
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
	const userUseCases = getUserUseCases();

	await adminUseCases.assertPermission({
		actorUserId: asUserId(session.user.id),
		permissionKey: PERMISSION_KEYS.USERS_READ,
		scope: { scopeType: "global" },
	});

	const result = await userUseCases.listUsersPaginated({
		page,
		limit,
		kind: "internal",
		...(search && { search }),
	});

	return (
		<UsersPage initialData={result} initialPage={page} initialSearch={search} />
	);
}
