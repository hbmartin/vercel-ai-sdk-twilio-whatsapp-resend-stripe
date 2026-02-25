"use server";

import { finalizeEnrollment } from "@/app/(auth)/totp";
import { type EnrollmentState, schema } from "./types";

export async function completeEnrollment(
	_: EnrollmentState,
	formData: FormData,
): Promise<EnrollmentState> {
	const parsed = schema.safeParse({
		token: formData.get("token"),
		password: formData.get("password"),
		totpCode: formData.get("totpCode"),
	});
	if (!parsed.success) {
		return { status: "invalid" };
	}

	const result = await finalizeEnrollment(parsed.data);
	if (result.success) {
		return { status: "success" };
	}

	if (result.reason === "auth_failed") {
		return { status: "auth_failed" };
	}
	if (result.reason === "totp_invalid") {
		return { status: "totp_invalid" };
	}
	if (result.reason === "update_failed") {
		return { status: "update_failed" };
	}

	return { status: "failed" };
}
