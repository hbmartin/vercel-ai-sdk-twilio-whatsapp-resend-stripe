import { z } from "zod";
import { auth } from "@/app/(auth)/auth";
import { getAdminUseCases } from "@/app/composition/admin";
import { PERMISSION_KEYS } from "@/modules/admin";
import {
	asChatId,
	asUserId,
	createAppErrorFromCode,
} from "@/modules/kernel/domain";
import { assertSameOrigin } from "@/modules/kernel/transport/csrf";
import {
	assertFetchMetadata,
	sendBeaconSameOriginPolicy,
} from "@/modules/kernel/transport/fetch-metadata";
import { handleHttpErrors } from "@/modules/kernel/transport/http-error-handler";

const adminUseCases = getAdminUseCases();

const releaseSchema = z.object({
	chatId: z.string().min(1).transform(asChatId),
});

/**
 * POST endpoint for releasing admin override.
 *
 * This endpoint exists separately from DELETE /api/admin/override because
 * navigator.sendBeacon() only supports POST requests. It's used when the
 * browser tab is closing or becoming hidden to release the override.
 *
 * Uses assertSameOrigin instead of assertCsrf because sendBeacon cannot
 * send custom headers (CSRF token). Same-origin validation via Origin/Referer
 * headers is still enforced for CSRF protection.
 */
export function POST(request: Request) {
	return handleHttpErrors(async () => {
		const session = await auth();
		if (!session?.user?.id) {
			throw createAppErrorFromCode("unauthorized:api");
		}

		const userId = asUserId(session.user.id);

		// Use assertSameOrigin instead of assertCsrf because this endpoint is
		// called via navigator.sendBeacon() which cannot send custom headers.
		// The browser still sends Origin/Referer headers automatically.
		assertFetchMetadata({
			request,
			policy: sendBeaconSameOriginPolicy,
		});
		assertSameOrigin(request);

		await adminUseCases.assertPermission({
			actorUserId: userId,
			permissionKey: PERMISSION_KEYS.MESSAGES_WRITE,
		});

		const json = await request.json();
		const { chatId } = releaseSchema.parse(json);

		await adminUseCases.releaseAdminOverride({
			adminId: userId,
			chatId,
		});

		return new Response(null, { status: 204 });
	});
}
