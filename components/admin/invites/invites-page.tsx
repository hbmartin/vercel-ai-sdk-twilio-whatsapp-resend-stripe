"use client";

import {
	useCallback,
	useEffect,
	useMemo,
	useState,
	useTransition,
} from "react";
import {
	copyInviteLink,
	createInvite,
	getExternalUserDetail,
	getInviteDetail,
	listInvites,
	revokeInvite,
} from "@/app/admin/actions/invites/invites-actions";
import { toExternalUserIdentity } from "@/app/admin/actions/invites/list-external-users-helpers";
import { toast } from "@/components/toast";
import type { ExternalUserAuthorityUser } from "@/modules/external-users";
import { normalizedEmailSchema } from "@/modules/kernel";
import { e164PhoneNumberSchema, userNameSchema } from "@/modules/kernel/domain";
import { DEFAULT_TRIAL_DAYS } from "@/modules/memberships/config/defaults";
import type { InviteStatus } from "@/modules/memberships/domain";
import { asInviteToken } from "@/modules/memberships/domain";
import {
	externalRefSchema,
	externalServiceIdSchema,
} from "@/modules/users/domain/external-service";
import { useAdminContext } from "../admin-context";
import { ExternalUsersSection } from "./external-users-section";
import { InviteCreateForm } from "./invite-create-form";
import { formatInvitePhone } from "./invites-format";
import { InvitesPageHeader } from "./invites-page-header";
import { InvitesTable } from "./invites-table";
import { InvitesTableFilters } from "./invites-table-filters";
import type { InviteWithDisplayToken } from "./invites-types";
import { OnboardingSimulationDialog } from "./onboarding-simulation-dialog";
import { SendInviteDialog } from "./send-invite-dialog";
import { useEnrichedProfileDetails } from "./use-enriched-profile-details";
import { useExpiringMessage } from "./use-expiring-message";
import { useExternalUsersDirectory } from "./use-external-users-directory";

interface ValidCreateInviteParams {
	email: ReturnType<typeof normalizedEmailSchema.parse>;
	name: ReturnType<typeof userNameSchema.parse>;
	phone: ReturnType<typeof e164PhoneNumberSchema.parse>;
	externalRef: ReturnType<typeof externalRefSchema.parse>;
	externalSource: ReturnType<typeof externalServiceIdSchema.parse>;
	trialDaysOverride?: number | undefined;
}

type CreateInviteValidationResult =
	| { outcome: "invalid" }
	| { outcome: "valid"; data: ValidCreateInviteParams };

interface InvitesPageProps {
	defaultTrialDays?: number | undefined;
}

interface CreateInviteFormState {
	isCreating: boolean;
	externalRef: string;
	externalSource: string;
	phoneError: string | undefined;
}

const initialCreateInviteFormState: CreateInviteFormState = {
	isCreating: false,
	externalRef: "",
	externalSource: "",
	phoneError: undefined,
};

export function InvitesPage({
	defaultTrialDays = DEFAULT_TRIAL_DAYS,
}: InvitesPageProps) {
	const { canWriteInvites, userEmail } = useAdminContext();
	const cacheScope = useMemo(
		() => `admin-invites:${userEmail ?? "anonymous"}`,
		[userEmail],
	);
	const [invites, setInvites] = useState<InviteWithDisplayToken[]>([]);
	const [total, setTotal] = useState(0);
	const [search, setSearch] = useState("");
	const [statusFilter, setStatusFilter] = useState<InviteStatus | "">("");
	const [isPending, startTransition] = useTransition();
	const [newInviteEmail, setNewInviteEmail] = useState("");
	const [newInviteName, setNewInviteName] = useState("");
	const [newInvitePhone, setNewInvitePhone] = useState("");
	const [createInviteFormState, setCreateInviteFormState] =
		useState<CreateInviteFormState>(initialCreateInviteFormState);
	const [error, setError] = useState<string | null>(null);
	const { message: successMessage, showMessage: showSuccessMessage } =
		useExpiringMessage({ durationMs: 3000 });
	const [inviteTokensById, setInviteTokensById] = useState<
		Record<string, string>
	>({});
	const [creatingExternalUserIds, setCreatingExternalUserIds] = useState<
		Set<string>
	>(new Set());
	const [pendingExternalUser, setPendingExternalUser] = useState<
		ExternalUserAuthorityUser | undefined
	>(undefined);
	const [simulationTarget, setSimulationTarget] = useState<
		ExternalUserAuthorityUser | undefined
	>(undefined);
	const [
		optimisticallyInvitedExternalUserIds,
		setOptimisticallyInvitedExternalUserIds,
	] = useState<Set<string>>(new Set());
	const {
		isCreating,
		externalRef: newInviteExternalRef,
		externalSource: newInviteExternalSource,
		phoneError,
	} = createInviteFormState;
	const setIsCreating = useCallback((value: boolean) => {
		setCreateInviteFormState((previous) => ({
			...previous,
			isCreating: value,
		}));
	}, []);
	const setPhoneError = useCallback((value: string | undefined) => {
		setCreateInviteFormState((previous) => ({
			...previous,
			phoneError: value,
		}));
	}, []);
	const setNewInviteExternalRef = useCallback((value: string) => {
		setCreateInviteFormState((previous) => ({
			...previous,
			externalRef: value,
		}));
	}, []);
	const setNewInviteExternalSource = useCallback((value: string) => {
		setCreateInviteFormState((previous) => ({
			...previous,
			externalSource: value,
		}));
	}, []);
	const {
		externalUserSearch,
		externalUsers,
		invitedExternalUserIds,
		externalUsersPaginationState,
		filterListOptions,
		isExternalAuthorityConfigured,
		loadMoreExternalUsers,
		retryExternalUsers,
		setExternalStatusFilter,
		setExternalUserSearch,
		externalStatusFilter,
	} = useExternalUsersDirectory({
		cacheScope,
	});
	const displayedInvitedExternalUserIds = useMemo(
		() =>
			new Set([
				...invitedExternalUserIds,
				...optimisticallyInvitedExternalUserIds,
			]),
		[invitedExternalUserIds, optimisticallyInvitedExternalUserIds],
	);

	const inviteDetails = useEnrichedProfileDetails<InviteWithDisplayToken>({
		fallbackErrorMessage: "Failed to load invite detail",
		getItemId: (invite) => invite.id,
		loadEnrichedProfile: async (invite) => {
			const result = await getInviteDetail({ userId: invite.userId });
			if (!result.success) {
				return { success: false as const, error: result.error };
			}
			return {
				success: true as const,
				enrichedFields: result.enrichedFields,
			};
		},
	});
	const externalUserDetails =
		useEnrichedProfileDetails<ExternalUserAuthorityUser>({
			fallbackErrorMessage: "Failed to load external user detail",
			getItemId: (externalUser) => toExternalUserIdentity(externalUser),
			loadEnrichedProfile: async (externalUser) => {
				const result = await getExternalUserDetail({
					externalRef: externalUser.externalRef,
				});
				if (!result.success) {
					return { success: false as const, error: result.error };
				}
				return {
					success: true as const,
					enrichedFields: result.enrichedFields,
				};
			},
		});

	const loadInvites = useCallback(
		(tokenOverrides?: Record<string, string>) => {
			startTransition(async () => {
				const result = await listInvites({
					...(search && { search }),
					...(statusFilter && { status: statusFilter }),
				});
				if (result.success) {
					const tokens = tokenOverrides ?? inviteTokensById;
					const invitesWithTokens = result.invites.map((invite) => {
						const tokenStr = tokens[invite.id];
						return {
							...invite,
							token: tokenStr ? asInviteToken(tokenStr) : null,
						};
					});
					setInvites(invitesWithTokens);
					setTotal(result.total);
					setError(null);
				}
			});
		},
		[inviteTokensById, search, statusFilter],
	);

	useEffect(() => {
		loadInvites();
	}, [loadInvites]);

	const validatePhone = useCallback((phone: string) => {
		if (!phone) {
			return {
				success: false as const,
				error: "Phone is required",
			};
		}
		const result = e164PhoneNumberSchema.safeParse(phone);
		if (!result.success) {
			return {
				success: false as const,
				error:
					"Please enter a valid phone number in E.164 format (e.g. +1234567890)",
			};
		}
		return { success: true as const, data: result.data };
	}, []);

	const validateExternalIdentity = useCallback(
		(params: {
			externalRef: ExternalUserAuthorityUser["externalRef"] | string;
			externalSource: ExternalUserAuthorityUser["externalSource"] | string;
		}) => {
			const externalRefResult = externalRefSchema.safeParse(params.externalRef);
			if (!externalRefResult.success) {
				setError("Please enter a valid external reference");
				return null;
			}
			const externalSourceResult = externalServiceIdSchema.safeParse(
				params.externalSource,
			);
			if (!externalSourceResult.success) {
				setError("Please enter a valid external source");
				return null;
			}

			return {
				externalRef: externalRefResult.data,
				externalSource: externalSourceResult.data,
			};
		},
		[],
	);

	const validateCreateInviteParams = useCallback(
		(params: {
			email: string;
			name: string;
			phone: string;
			externalRef: ExternalUserAuthorityUser["externalRef"] | string;
			externalSource: ExternalUserAuthorityUser["externalSource"] | string;
			trialDaysOverride?: number | undefined;
		}): CreateInviteValidationResult => {
			const nameResult = userNameSchema.safeParse(params.name);
			if (!nameResult.success) {
				setError("Please enter a name");
				return { outcome: "invalid" };
			}
			const emailResult = normalizedEmailSchema.safeParse(params.email);
			if (!emailResult.success) {
				setError("Please enter a valid email address");
				return { outcome: "invalid" };
			}
			const phoneResult = validatePhone(params.phone);
			if (!phoneResult.success) {
				setPhoneError(phoneResult.error);
				return { outcome: "invalid" };
			}
			setPhoneError(undefined);
			const externalIdentity = validateExternalIdentity({
				externalRef: params.externalRef,
				externalSource: params.externalSource,
			});
			if (!externalIdentity) {
				return { outcome: "invalid" };
			}
			if (
				params.trialDaysOverride !== undefined &&
				(!Number.isInteger(params.trialDaysOverride) ||
					params.trialDaysOverride < 0)
			) {
				setError("Trial days override must be a non-negative integer");
				return { outcome: "invalid" };
			}

			setError(null);
			return {
				outcome: "valid",
				data: {
					email: emailResult.data,
					name: nameResult.data,
					phone: phoneResult.data,
					externalRef: externalIdentity.externalRef,
					externalSource: externalIdentity.externalSource,
					trialDaysOverride: params.trialDaysOverride,
				},
			};
		},
		[validateExternalIdentity, validatePhone, setPhoneError],
	);

	const createInviteFromUser = async (params: {
		email: string;
		name: string;
		phone: string;
		externalRef: ExternalUserAuthorityUser["externalRef"] | string;
		externalSource: ExternalUserAuthorityUser["externalSource"] | string;
		trialDaysOverride?: number | undefined;
	}): Promise<boolean> => {
		const validationResult = validateCreateInviteParams(params);
		if (validationResult.outcome === "invalid") {
			return false;
		}
		const result = await createInvite(validationResult.data);

		if (result.success) {
			const createdInvite = result.invite;
			const nextTokens = {
				...inviteTokensById,
				[createdInvite.id]: createdInvite.token,
			};
			setInviteTokensById(nextTokens);
			loadInvites(nextTokens);
			setNewInviteEmail("");
			setNewInviteName("");
			setNewInvitePhone("");
			setCreateInviteFormState({ ...initialCreateInviteFormState });
			showSuccessMessage("Invite created successfully");
			if (result.warning?.code === "external_status_update_failed") {
				toast({
					type: "error",
					description: result.warning.message,
				});
			}
			return true;
		}

		setError(result.error ?? "Failed to create invite");
		return false;
	};

	const handlePhoneBlur = () => {
		const result = validatePhone(newInvitePhone);
		setPhoneError(result.success ? undefined : result.error);
	};

	const handlePhoneChange = (value: string) => {
		setNewInvitePhone(value);
		if (phoneError) {
			const result = validatePhone(value);
			setPhoneError(result.success ? undefined : result.error);
		}
	};

	const handleCreateInvite = async () => {
		await createInviteFromUser({
			email: newInviteEmail,
			name: newInviteName,
			phone: newInvitePhone,
			externalRef: newInviteExternalRef,
			externalSource: newInviteExternalSource,
		});
	};

	const handleCreateInviteForExternalUser = (
		externalUser: ExternalUserAuthorityUser,
	) => {
		setError(null);
		setPendingExternalUser(externalUser);
	};

	const handleConfirmSendInvite = async (params: {
		trialDaysOverride: number | undefined;
	}) => {
		if (!pendingExternalUser) {
			return;
		}
		const externalUser = pendingExternalUser;
		const externalUserId = toExternalUserIdentity(externalUser);
		setCreatingExternalUserIds((previous) => {
			const next = new Set(previous);
			next.add(externalUserId);
			return next;
		});
		try {
			const inviteCreated = await createInviteFromUser({
				email: externalUser.email,
				name: externalUser.name,
				phone: externalUser.phone,
				externalRef: externalUser.externalRef,
				externalSource: externalUser.externalSource,
				trialDaysOverride: params.trialDaysOverride,
			});
			if (inviteCreated) {
				setOptimisticallyInvitedExternalUserIds((previous) => {
					const next = new Set(previous);
					next.add(externalUserId);
					return next;
				});
				setPendingExternalUser(undefined);
			}
		} finally {
			setCreatingExternalUserIds((previous) => {
				const next = new Set(previous);
				next.delete(externalUserId);
				return next;
			});
		}
	};

	const handleRevoke = async (inviteId: string) => {
		const result = await revokeInvite({ inviteId });
		if (result.success) {
			showSuccessMessage("Invite revoked");
			loadInvites();
		} else {
			setError(result.error ?? "Failed to revoke invite");
		}
	};

	const handleCopyLink = async (token: string | null) => {
		if (!token) {
			setError("Invite link is unavailable. Create a new invite link.");
			return;
		}
		const result = await copyInviteLink({ token });
		if (result.success && result.url) {
			try {
				await navigator.clipboard.writeText(result.url);
				showSuccessMessage("Link copied to clipboard");
			} catch (error) {
				console.error(error);
				setError("Failed to copy to clipboard");
			}
		}
	};

	const cancelCreateInvite = useCallback(() => {
		setCreateInviteFormState({ ...initialCreateInviteFormState });
	}, []);

	const showManualCreateButton =
		canWriteInvites && isExternalAuthorityConfigured === "not-configured";
	const showManualCreateForm =
		isCreating && isExternalAuthorityConfigured === "not-configured";
	const pendingExternalUserId = pendingExternalUser
		? toExternalUserIdentity(pendingExternalUser)
		: undefined;
	const isSubmittingExternalInvite =
		pendingExternalUserId !== undefined &&
		creatingExternalUserIds.has(pendingExternalUserId);

	return (
		<div>
			<InvitesPageHeader
				onCreateInvite={() => setIsCreating(true)}
				showManualCreateButton={showManualCreateButton}
			/>

			{successMessage && (
				<div className="mb-4 rounded-lg bg-green-500/20 p-3 text-green-400">
					{successMessage}
				</div>
			)}

			{error && (
				<div className="mb-4 rounded-lg bg-red-500/20 p-3 text-red-400">
					{error}
				</div>
			)}

			{isExternalAuthorityConfigured !== "not-configured" && (
				<ExternalUsersSection
					canWriteInvites={canWriteInvites}
					creatingExternalUserIds={creatingExternalUserIds}
					expandedExternalUserId={externalUserDetails.expandedItemId}
					externalStatusFilter={externalStatusFilter}
					externalUserDetail={externalUserDetails.detailEntries}
					externalUserSearch={externalUserSearch}
					externalUsers={externalUsers}
					filterListOptions={filterListOptions}
					formatPhone={formatInvitePhone}
					invitedExternalUserIds={displayedInvitedExternalUserIds}
					onCreateInviteForExternalUser={handleCreateInviteForExternalUser}
					onExternalStatusFilterChange={setExternalStatusFilter}
					onExternalUserSearchChange={setExternalUserSearch}
					onHoverExternalUser={externalUserDetails.prefetchDetail}
					onLoadMore={loadMoreExternalUsers}
					onRetry={retryExternalUsers}
					onSimulateOnboarding={setSimulationTarget}
					onToggleExternalUser={externalUserDetails.toggleExpandedItem}
					paginationState={externalUsersPaginationState}
				/>
			)}

			{showManualCreateForm && (
				<InviteCreateForm
					email={newInviteEmail}
					externalRef={newInviteExternalRef}
					externalSource={newInviteExternalSource}
					name={newInviteName}
					onCancel={cancelCreateInvite}
					onCreate={handleCreateInvite}
					onEmailChange={setNewInviteEmail}
					onExternalRefChange={setNewInviteExternalRef}
					onExternalSourceChange={setNewInviteExternalSource}
					onNameChange={setNewInviteName}
					onPhoneBlur={handlePhoneBlur}
					onPhoneChange={handlePhoneChange}
					phone={newInvitePhone}
					phoneError={phoneError}
				/>
			)}

			<InvitesTableFilters
				onSearchChange={setSearch}
				onStatusFilterChange={setStatusFilter}
				search={search}
				statusFilter={statusFilter}
			/>

			<InvitesTable
				canWriteInvites={canWriteInvites}
				expandedInviteId={inviteDetails.expandedItemId}
				inviteDetail={inviteDetails.detailEntries}
				invites={invites}
				isPending={isPending}
				onCopyLink={handleCopyLink}
				onHover={inviteDetails.prefetchDetail}
				onRevoke={handleRevoke}
				onToggle={inviteDetails.toggleExpandedItem}
			/>

			<div className="mt-4 text-muted-foreground text-sm">
				Showing {invites.length} of {total} invites
			</div>

			<SendInviteDialog
				defaultTrialDays={defaultTrialDays}
				externalUser={pendingExternalUser}
				formatPhone={formatInvitePhone}
				isSubmitting={isSubmittingExternalInvite}
				onClose={() => setPendingExternalUser(undefined)}
				onConfirm={handleConfirmSendInvite}
				open={pendingExternalUser !== undefined}
			/>

			<OnboardingSimulationDialog
				externalUser={simulationTarget}
				onClose={() => setSimulationTarget(undefined)}
				open={simulationTarget !== undefined}
			/>
		</div>
	);
}
