import { AppError, type UserId } from "@/modules/kernel/domain";
import type {
	ExternalRef,
	ExternalServiceId,
} from "@/modules/users/domain/external-service";

export class ExternalUserIdentityMismatchError extends AppError {
	constructor(params: {
		userId: UserId;
		expectedRef: ExternalRef;
		actualRef: ExternalRef;
		expectedSource: ExternalServiceId;
		actualSource: ExternalServiceId;
	}) {
		super({
			code: "external_users.identity_mismatch",
			message: "External user identity mismatch during verification",
			category: "conflict",
			details: params,
		});
		this.name = "ExternalUserIdentityMismatchError";
	}
}
