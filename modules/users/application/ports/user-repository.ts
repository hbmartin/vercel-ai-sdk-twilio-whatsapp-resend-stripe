import type { NormalizedEmail } from "@/modules/kernel";
import type {
	E164PhoneNumber,
	NonEmptyArray,
	UserId,
	UserName,
} from "@/modules/kernel/domain";
import type { SubscriptionStatus } from "@/modules/memberships";
import type {
	AuthCredentials,
	ExternalRef,
	ExternalServiceId,
	OnboardingRecord,
	User,
	UserKind,
	UserStatus,
} from "../../domain";

export interface InternalCreateUserParams {
	kind: "internal";
	email: NormalizedEmail;
	name: UserName;
	phone: E164PhoneNumber;
	hashedPassword: string;
	status?: UserStatus | undefined;
}

export interface ExternalCreateUserParams {
	kind: "external";
	email: NormalizedEmail;
	name: UserName;
	phone: E164PhoneNumber;
	externalSource: ExternalServiceId;
	externalRef: ExternalRef;
	lastExternalVerificationAt: Date;
	status?: UserStatus | undefined;
}

export type CreateUserParams =
	| InternalCreateUserParams
	| ExternalCreateUserParams;

export interface UpdateUserParams {
	id: UserId;
	email?: NormalizedEmail | undefined;
	phone?: E164PhoneNumber | undefined;
	name?: UserName | undefined;
	hashedPassword?: string | undefined;
	lastExternalVerificationAt?: Date | undefined;
	status?: UserStatus | undefined;
}

export type UpdateUserResult =
	| { outcome: "not_found" }
	| { outcome: "updated"; previous: User; updated: User };

export interface UpdateStatusIfCurrentParams {
	id: UserId;
	newStatus: UserStatus;
	expectedCurrentStatuses: NonEmptyArray<UserStatus>;
}

export type UpdateStatusIfCurrentResult =
	| { outcome: "updated" }
	| { outcome: "not_updated" };

export interface ListUsersPaginatedParams {
	page: number;
	limit: number;
	search?: string;
	kind?: UserKind;
}

export type UserWithLastMessage = User & {
	isTotpEnabled: boolean;
	lastMessageAt: Date | null;
};

export interface ListUsersPaginatedResult {
	users: UserWithLastMessage[];
	total: number;
}

export interface FunnelUserRow {
	id: UserId;
	name: UserName;
	email: NormalizedEmail;
	phone: E164PhoneNumber;
	status: UserStatus;
	onboardingProfile: OnboardingRecord | null;
	lastMessageAt: Date | null;
	subscriptionStatus: SubscriptionStatus | null;
}

export interface UserRepository {
	getByEmail: (email: NormalizedEmail) => Promise<User | null>;
	getByPhone: (phone: E164PhoneNumber) => Promise<User | null>;
	getByExternalRef: (
		externalSource: ExternalServiceId,
		externalRef: ExternalRef,
	) => Promise<User | null>;
	getUsersByExternalRefs: (
		externalSource: ExternalServiceId,
		externalRefs: ExternalRef[],
	) => Promise<User[]>;
	getById: (id: UserId) => Promise<User | null>;
	getCredentialsByEmail: (email: string) => Promise<AuthCredentials | null>;
	getCredentialsById: (id: UserId) => Promise<AuthCredentials | null>;
	resetTotp: (id: UserId) => Promise<boolean>;
	setTotp: (params: {
		id: UserId;
		encryptedSecret: string;
		lastTotpUsedAt?: Date | undefined;
	}) => Promise<boolean>;
	consumeTotpWindow: (params: {
		id: UserId;
		windowStartedAt: Date;
	}) => Promise<boolean>;
	create: (params: CreateUserParams) => Promise<User>;
	update: (params: UpdateUserParams) => Promise<UpdateUserResult>;
	updateStatusIfCurrent: (
		params: UpdateStatusIfCurrentParams,
	) => Promise<UpdateStatusIfCurrentResult>;
	delete: (id: UserId) => Promise<boolean>;
	deleteByIdReturningUser: (id: UserId) => Promise<User | null>;
	countUsers: () => Promise<number>;
	listPaginated: (
		params: ListUsersPaginatedParams,
	) => Promise<ListUsersPaginatedResult>;
	saveOnboardingProfile: (params: {
		id: UserId;
		onboardingProfile: OnboardingRecord;
		onboardingSummary: string;
	}) => Promise<{ outcome: "saved" } | { outcome: "not_found" }>;
	listExternalUsersForFunnel: () => Promise<FunnelUserRow[]>;
}
