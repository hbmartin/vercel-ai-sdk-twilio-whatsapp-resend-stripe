import { redirect } from "next/navigation";
import type { ReactElement } from "react";
import { auth } from "@/app/(auth)/auth";
import { getAdminUseCases } from "@/app/composition/admin";
import type { PermissionKey } from "@/modules/admin";
import { asUserId } from "@/modules/kernel/domain";

export namespace WithAdminPermission {
	export type PageComponent<Props extends Record<string, unknown>> = (
		props: Props,
	) => Promise<ReactElement> | ReactElement;

	export interface Params<Props extends Record<string, unknown>> {
		permissionKey: PermissionKey;
		Component: PageComponent<Props>;
	}
}

export function withAdminPermission<
	Props extends Record<string, unknown> = Record<string, never>,
>({ permissionKey, Component }: WithAdminPermission.Params<Props>) {
	return async function AdminPermissionPage(props: Props) {
		const session = await auth();
		const userId = session?.user?.id;
		if (!userId) {
			redirect("/login");
		}

		const adminUseCases = getAdminUseCases();

		await adminUseCases.assertPermission({
			actorUserId: asUserId(userId),
			permissionKey,
			scope: { scopeType: "global" },
		});

		return <Component {...props} />;
	};
}
