import { redirect } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { auth } from "@/app/(auth)/auth";
import { getAdminUseCases } from "@/app/composition/admin";
import { AuditPage } from "@/components/admin/audit/audit-page";
import { ADMIN_PAGE_SIZE, PERMISSION_KEYS } from "@/modules/admin";
import { parseOptional } from "@/modules/kernel";
import { asUserId } from "@/modules/kernel/domain";
import {
	createParamsAdapter,
	parsePaginationParams,
} from "@/modules/kernel/transport/pagination";

interface SearchParams {
	page?: string;
	action?: string;
	userId?: string;
	permissionKey?: string;
}

const ALLOWED_ACTIONS = ["grant", "revoke"] as const;

const NonEmptyTrimmedStringSchema = z
	.string()
	.transform((s) => s.trim())
	.refine((s) => s.length > 0);

const ActionSchema = z.enum(ALLOWED_ACTIONS);

function parseAuditSearchParams(params: SearchParams) {
	return {
		action: parseOptional(ActionSchema, params.action),
		userId: parseOptional(NonEmptyTrimmedStringSchema, params.userId),
		permissionKey: parseOptional(
			NonEmptyTrimmedStringSchema,
			params.permissionKey,
		),
	};
}

export default function Page({
	searchParams,
}: {
	searchParams: Promise<SearchParams>;
}) {
	return (
		<Suspense fallback={<div className="animate-pulse p-4">Loading...</div>}>
			<AdminAuditPage searchParams={searchParams} />
		</Suspense>
	);
}

async function AdminAuditPage({
	searchParams,
}: {
	searchParams: Promise<SearchParams>;
}) {
	const session = await auth();
	if (!session?.user?.id) {
		redirect("/login");
	}

	const params = await searchParams;
	const { page, limit } = parsePaginationParams(createParamsAdapter(params), {
		defaultLimit: ADMIN_PAGE_SIZE,
	});
	const validated = parseAuditSearchParams(params);

	const adminUseCases = getAdminUseCases();

	await adminUseCases.assertPermission({
		actorUserId: asUserId(session.user.id),
		permissionKey: PERMISSION_KEYS.AUDIT_READ,
		scope: { scopeType: "global" },
	});

	const filters = {
		...(validated.action && { action: validated.action }),
		...(validated.userId && { userId: asUserId(validated.userId) }),
		...(validated.permissionKey && { permissionKey: validated.permissionKey }),
	};

	const result = await adminUseCases.getAuditLog({
		actorUserId: asUserId(session.user.id),
		page,
		limit,
		filters,
	});

	return (
		<AuditPage
			initialData={result}
			initialFilters={filters}
			initialPage={page}
		/>
	);
}
