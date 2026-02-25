import { auth } from "@/app/(auth)/auth";
import { PERMISSION_KEYS } from "@/modules/admin";
import {
	isAdminAuthSuccess,
	verifyAdminAuth,
} from "@/modules/admin/transport/verify-admin-auth";
import {
	csrfTokenResponseSchema,
	getOrCreateCsrfToken,
	handleHttpErrors,
} from "@/modules/kernel/transport";

export const GET = auth((request) =>
	handleHttpErrors(async () => {
		const authResult = await verifyAdminAuth({
			session: request.auth ?? null,
			requiredPermission: PERMISSION_KEYS.ACCESS_READ,
		});
		if (!isAdminAuthSuccess(authResult)) {
			return authResult;
		}

		const { token, cookieHeader } = getOrCreateCsrfToken(request);
		const payload = csrfTokenResponseSchema.parse({ csrfToken: token });
		const response = Response.json(payload);

		if (cookieHeader) {
			response.headers.append("Set-Cookie", cookieHeader);
		}

		return response;
	}),
);
