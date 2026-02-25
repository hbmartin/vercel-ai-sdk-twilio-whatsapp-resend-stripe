export {
	asUserId,
	toUserName,
	type UserId,
	type UserName,
} from "@/modules/kernel/domain";
export type { PasswordHasher } from "./application/ports/password-hasher";
export type {
	PaymentLinkOutcome,
	PaymentLinkProvider,
} from "./application/ports/payment-link-provider";
export type {
	CreateUserParams,
	ExternalCreateUserParams,
	FunnelUserRow,
	InternalCreateUserParams,
	ListUsersPaginatedParams,
	ListUsersPaginatedResult,
	UpdateStatusIfCurrentParams,
	UpdateStatusIfCurrentResult,
	UpdateUserParams,
	UpdateUserResult,
	UserRepository,
	UserWithLastMessage,
} from "./application/ports/user-repository";
export { createAuthenticateSession } from "./application/use-cases/authenticate-session";
export type { CompleteOnboarding } from "./application/use-cases/complete-onboarding";
export {
	completeOnboardingResultSchema,
	createCompleteOnboarding,
} from "./application/use-cases/complete-onboarding";
export { createCreateUser } from "./application/use-cases/create-user";
export { createDeleteUser } from "./application/use-cases/delete-user";
export { createGetAuthCredentialsByEmail } from "./application/use-cases/get-auth-credentials-by-email";
export { createGetAuthCredentialsById } from "./application/use-cases/get-auth-credentials-by-id";
export type {
	FunnelData,
	FunnelStage,
	FunnelStats,
	FunnelUser,
} from "./application/use-cases/get-funnel-data";
export {
	classifyStage,
	createGetFunnelData,
	FUNNEL_STAGES,
} from "./application/use-cases/get-funnel-data";
export { createGetUserByEmail } from "./application/use-cases/get-user-by-email";
export { createGetUserByExternalRef } from "./application/use-cases/get-user-by-external-ref";
export { createGetUserById } from "./application/use-cases/get-user-by-id";
export { createGetUserByPhone } from "./application/use-cases/get-user-by-phone";
export { createGetUsersByExternalRefs } from "./application/use-cases/get-users-by-external-refs";
export { createInvalidateUserByExternalRefCache } from "./application/use-cases/invalidate-user-by-external-ref-cache";
export { createResetUserTotp } from "./application/use-cases/reset-user-totp";
export { createSetUserTotp } from "./application/use-cases/set-user-totp";
export { createUpdateUser } from "./application/use-cases/update-user";
export { createVerifyUserTotp } from "./application/use-cases/verify-user-totp";
export type {
	AuthCredentials,
	ExternalUser,
	InternalUser,
	OnboardingMetadata,
	OnboardingProfile,
	OnboardingRecord,
	User,
	UserKind,
	UserStatus,
} from "./domain";
export {
	asExternalRef,
	DuplicateUserError,
	type ExternalRef,
	type ExternalServiceId,
	externalRefSchema,
	externalServiceIdSchema,
	isDuplicateUserError,
	isPendingPaymentUserStatus,
	onboardingProfileSchema,
	onboardingRecordSchema,
	parseUserRecord,
	USER_STATUSES,
	userKindSchema,
	userSchema,
	userStatusSchema,
} from "./domain";
export { createUserUseCases, type UserUseCases } from "./factory";
