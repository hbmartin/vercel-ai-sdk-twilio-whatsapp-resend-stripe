import {
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
	useTransition,
} from "react";
import {
	getFilterListOptions,
	listExternalUsers,
} from "@/app/admin/actions/invites/invites-actions";
import { toExternalUserIdentity } from "@/app/admin/actions/invites/list-external-users-helpers";
import { ADMIN_PAGE_SIZE } from "@/modules/admin/domain";
import type {
	ExternalUserAuthorityUser,
	FilterListOptions,
} from "@/modules/external-users";
import { createClientLogger } from "@/modules/kernel/observability/client-logger";
import {
	cacheFilterListOptions,
	setCachedExternalStatusFilter,
	useCachedFilters,
} from "./invites-filter-cache";
import type {
	ExternalAuthorityConfigurationState,
	ExternalStatusId,
	ExternalUsersPaginationState,
} from "./invites-types";

const logger = createClientLogger("admin.invites.external-users-directory");

type ListExternalUsersResult = Awaited<ReturnType<typeof listExternalUsers>>;
type ListExternalUsersSuccessResult = Extract<
	ListExternalUsersResult,
	{ success: true }
>;

interface UseExternalUsersDirectoryParams {
	cacheScope: string;
}

interface UseExternalUsersDirectoryResult {
	externalUserSearch: string;
	setExternalUserSearch: (value: string) => void;
	externalUsers: ExternalUserAuthorityUser[];
	invitedExternalUserIds: ReadonlySet<string>;
	externalUsersPaginationState: ExternalUsersPaginationState;
	externalUsersTotal: number | undefined;
	filterListOptions: FilterListOptions | undefined;
	isExternalAuthorityConfigured: ExternalAuthorityConfigurationState;
	loadMoreExternalUsers: () => void;
	retryExternalUsers: () => void;
	setExternalStatusFilter: (nextStatusId: ExternalStatusId | undefined) => void;
	externalStatusFilter: ExternalStatusId | undefined;
}

interface ExternalUsersRequestState {
	queryKey: string;
	version: number;
}

interface ExternalUsersState {
	users: ExternalUserAuthorityUser[];
	invitedExternalRefs: string[];
	total: number | undefined;
	hasMore: boolean;
	nextOffset: number;
}

const EMPTY_EXTERNAL_USERS_STATE: ExternalUsersState = {
	users: [],
	invitedExternalRefs: [],
	total: undefined,
	hasMore: false,
	nextOffset: 0,
};

function dedupeExternalUsers(
	users: ExternalUserAuthorityUser[],
): ExternalUserAuthorityUser[] {
	const seenExternalUsers = new Set<string>();
	return users.filter((user) => {
		const userIdentity = toExternalUserIdentity(user);
		if (seenExternalUsers.has(userIdentity)) {
			return false;
		}
		seenExternalUsers.add(userIdentity);
		return true;
	});
}

function dedupeExternalRefs(externalRefs: string[]): string[] {
	return [...new Set(externalRefs)];
}

// biome-ignore lint/complexity/noExcessiveLinesPerFunction: Hook intentionally composes cache hydration, search debounce, pagination, and stale-request protection.
export function useExternalUsersDirectory({
	cacheScope,
}: UseExternalUsersDirectoryParams): UseExternalUsersDirectoryResult {
	const [externalUsersState, setExternalUsersState] =
		useState<ExternalUsersState>(EMPTY_EXTERNAL_USERS_STATE);
	const [externalUserSearch, setExternalUserSearch] = useState("");
	const [debouncedExternalUserSearch, setDebouncedExternalUserSearch] =
		useState("");
	const [isExternalUsersPending, startExternalUsersTransition] =
		useTransition();
	const [hasResolvedExternalUsersQuery, setHasResolvedExternalUsersQuery] =
		useState(false);
	const [externalUsersError, setExternalUsersError] = useState<string | null>(
		null,
	);
	const [isExternalAuthorityConfigured, setIsExternalAuthorityConfigured] =
		useState<ExternalAuthorityConfigurationState>("loading");
	const [isFilterListReady, setIsFilterListReady] = useState(false);
	const cachedFilters = useCachedFilters(cacheScope);
	const { externalStatusFilter, filterListOptions } = cachedFilters;
	const externalUsersRequestStateRef = useRef<ExternalUsersRequestState>({
		version: 0,
		queryKey: "",
	});
	const inFlightRequestRef = useRef<ExternalUsersRequestState | null>(null);
	const {
		users: externalUsers,
		invitedExternalRefs,
		total: externalUsersTotal,
		hasMore: externalUsersHasMore,
		nextOffset: externalUsersNextOffset,
	} = externalUsersState;

	const resetExternalUsers = useCallback(() => {
		setExternalUsersState(EMPTY_EXTERNAL_USERS_STATE);
	}, []);

	const applyExternalUsersError = useCallback(
		(params: { mode: "reset" | "append"; message: string }) => {
			if (params.mode === "reset") {
				resetExternalUsers();
			}
			setExternalUsersError(params.message);
		},
		[resetExternalUsers],
	);

	const applyExternalUsersSuccess = useCallback(
		(params: {
			mode: "reset" | "append";
			result: ListExternalUsersSuccessResult;
		}) => {
			const { mode, result } = params;
			setIsExternalAuthorityConfigured(
				result.isExternalAuthorityConfigured ? "configured" : "not-configured",
			);
			if (!result.isExternalAuthorityConfigured) {
				resetExternalUsers();
				return;
			}

			if (mode === "reset") {
				setExternalUsersState({
					users: dedupeExternalUsers(result.users),
					invitedExternalRefs: dedupeExternalRefs(result.invitedExternalRefs),
					hasMore: result.hasMore,
					total: result.total,
					nextOffset: result.nextOffset,
				});
				return;
			}

			setExternalUsersState((previousState) => {
				const nextOffset = Math.max(
					previousState.nextOffset,
					result.nextOffset,
				);
				const didOffsetAdvance = nextOffset > previousState.nextOffset;
				const shouldStopPagination = result.hasMore && !didOffsetAdvance;
				if (shouldStopPagination) {
					logger.warn({
						event: "invites.external_users.pagination_stalled",
						details: {
							queryKey: externalUsersRequestStateRef.current.queryKey,
							previousOffset: previousState.nextOffset,
							nextOffset: result.nextOffset,
							incomingUsers: result.users.length,
						},
					});
				}

				return {
					users: dedupeExternalUsers([...previousState.users, ...result.users]),
					invitedExternalRefs: dedupeExternalRefs([
						...previousState.invitedExternalRefs,
						...result.invitedExternalRefs,
					]),
					hasMore: shouldStopPagination ? false : result.hasMore,
					total: result.total,
					nextOffset,
				};
			});
		},
		[resetExternalUsers],
	);

	// Track the active (queryKey, version) pair so stale responses are ignored and only
	// the latest request can mutate state.
	const isStaleExternalUsersRequest = useCallback(
		(params: { queryKey: string; requestVersion: number }) => {
			const { queryKey, requestVersion } = params;
			return (
				requestVersion !== externalUsersRequestStateRef.current.version ||
				queryKey !== externalUsersRequestStateRef.current.queryKey
			);
		},
		[],
	);

	const clearInFlightRequest = useCallback(
		(params: { queryKey: string; requestVersion: number }) => {
			const activeRequest = inFlightRequestRef.current;
			if (
				activeRequest?.queryKey === params.queryKey &&
				activeRequest.version === params.requestVersion
			) {
				inFlightRequestRef.current = null;
			}
		},
		[],
	);

	const finalizeExternalUsersRequest = useCallback(
		(params: {
			mode: "reset" | "append";
			queryKey: string;
			requestVersion: number;
			result: ListExternalUsersResult | null;
		}) => {
			const { mode, queryKey, requestVersion, result } = params;
			if (
				isStaleExternalUsersRequest({
					queryKey,
					requestVersion,
				})
			) {
				clearInFlightRequest({ queryKey, requestVersion });
				return;
			}

			clearInFlightRequest({ queryKey, requestVersion });
			setHasResolvedExternalUsersQuery(true);

			if (result === null) {
				applyExternalUsersError({
					mode,
					message: "Unable to load external users right now. Please try again.",
				});
				return;
			}

			if (!result.success) {
				applyExternalUsersError({
					mode,
					message: result.error ?? "Unable to load external users right now.",
				});
				return;
			}

			applyExternalUsersSuccess({ mode, result });
		},
		[
			applyExternalUsersError,
			applyExternalUsersSuccess,
			clearInFlightRequest,
			isStaleExternalUsersRequest,
		],
	);

	const externalUsersQueryKey = useMemo(
		() =>
			JSON.stringify({
				search: debouncedExternalUserSearch,
				externalStatusFilter,
				statusAttributeSlug: filterListOptions?.attributeSlug,
			}),
		[debouncedExternalUserSearch, externalStatusFilter, filterListOptions],
	);

	const resolveExternalUsers = useCallback(
		async (params: {
			mode: "reset" | "append";
			offset: number;
			queryKey: string;
			requestVersion: number;
		}) => {
			const { mode, offset, queryKey, requestVersion } = params;
			setExternalUsersError(null);

			let result: ListExternalUsersResult | null = null;
			try {
				result = await listExternalUsers({
					...(debouncedExternalUserSearch && {
						search: debouncedExternalUserSearch,
					}),
					limit: ADMIN_PAGE_SIZE,
					offset,
					...(externalStatusFilter &&
						filterListOptions && {
							statusId: externalStatusFilter,
							statusAttributeSlug: filterListOptions.attributeSlug,
						}),
				});
			} catch {
				// handled below as a failed fetch
			}

			finalizeExternalUsersRequest({
				mode,
				queryKey,
				requestVersion,
				result,
			});
		},
		[
			debouncedExternalUserSearch,
			externalStatusFilter,
			filterListOptions,
			finalizeExternalUsersRequest,
		],
	);

	const loadExternalUsers = useCallback(
		(params: { mode: "reset" | "append" }) => {
			const { mode } = params;
			if (mode === "append" && (!externalUsersHasMore || externalUsersError)) {
				return;
			}

			const activeRequest = inFlightRequestRef.current;
			if (activeRequest && activeRequest.queryKey === externalUsersQueryKey) {
				return;
			}
			if (mode === "reset") {
				setHasResolvedExternalUsersQuery(false);
			}

			const offset = mode === "append" ? externalUsersNextOffset : 0;
			const requestVersion = externalUsersRequestStateRef.current.version + 1;
			externalUsersRequestStateRef.current = {
				version: requestVersion,
				queryKey: externalUsersQueryKey,
			};
			inFlightRequestRef.current = {
				queryKey: externalUsersQueryKey,
				version: requestVersion,
			};

			startExternalUsersTransition(async () => {
				await resolveExternalUsers({
					mode,
					offset,
					queryKey: externalUsersQueryKey,
					requestVersion,
				});
			});
		},
		[
			externalUsersError,
			externalUsersHasMore,
			externalUsersNextOffset,
			externalUsersQueryKey,
			resolveExternalUsers,
		],
	);

	const loadExternalUsersRef = useRef(loadExternalUsers);
	useEffect(() => {
		loadExternalUsersRef.current = loadExternalUsers;
	}, [loadExternalUsers]);

	const loadMoreExternalUsers = useCallback(() => {
		loadExternalUsers({ mode: "append" });
	}, [loadExternalUsers]);

	const retryExternalUsers = useCallback(() => {
		resetExternalUsers();
		loadExternalUsers({ mode: "reset" });
	}, [loadExternalUsers, resetExternalUsers]);

	const setExternalStatusFilter = useCallback(
		(nextStatusId: ExternalStatusId | undefined) => {
			setCachedExternalStatusFilter({
				scope: cacheScope,
				externalStatusFilter: nextStatusId,
			});
			setExternalUsersState(EMPTY_EXTERNAL_USERS_STATE);
		},
		[cacheScope],
	);

	useEffect(() => {
		const timeoutId = setTimeout(() => {
			setDebouncedExternalUserSearch(externalUserSearch.trim());
		}, 300);

		return () => {
			clearTimeout(timeoutId);
		};
	}, [externalUserSearch]);

	useEffect(() => {
		let isActive = true;
		setIsFilterListReady(false);

		// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: This effect intentionally keeps cancellation and cache hydration in one flow.
		const resolveFilterListOptions = async () => {
			try {
				const result = await getFilterListOptions();
				if (!isActive) {
					return;
				}
				if (result.success && result.filterListOptions) {
					cacheFilterListOptions({
						scope: cacheScope,
						filterListOptions: result.filterListOptions,
					});
				}
			} catch (error) {
				logger.warn({
					event: "invites.external_users.filter_list_options.failed",
					details: {
						error: error instanceof Error ? error.message : String(error),
					},
				});
			} finally {
				if (isActive) {
					setIsFilterListReady(true);
				}
			}
		};

		resolveFilterListOptions().catch(() => undefined);

		return () => {
			isActive = false;
		};
	}, [cacheScope]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: externalUsersQueryKey is an intentional trigger to refetch when search/filter changes.
	useEffect(() => {
		if (!isFilterListReady) {
			return;
		}
		setExternalUsersState(EMPTY_EXTERNAL_USERS_STATE);
		loadExternalUsersRef.current({ mode: "reset" });
	}, [isFilterListReady, externalUsersQueryKey]);

	const externalUsersPaginationState: ExternalUsersPaginationState =
		externalUsersError
			? { status: "error", message: externalUsersError }
			: !(isFilterListReady && hasResolvedExternalUsersQuery) ||
					isExternalUsersPending
				? { status: "loading" }
				: externalUsersHasMore
					? { status: "idle-has-more" }
					: { status: "idle-complete" };
	const invitedExternalUserIds = useMemo(
		() => new Set(invitedExternalRefs),
		[invitedExternalRefs],
	);

	return {
		externalUserSearch,
		setExternalUserSearch,
		externalUsers,
		invitedExternalUserIds,
		externalUsersPaginationState,
		externalUsersTotal,
		filterListOptions,
		isExternalAuthorityConfigured,
		loadMoreExternalUsers,
		retryExternalUsers,
		setExternalStatusFilter,
		externalStatusFilter,
	};
}
