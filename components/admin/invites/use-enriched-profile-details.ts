import {
	type Dispatch,
	type MutableRefObject,
	type SetStateAction,
	useCallback,
	useRef,
	useState,
} from "react";
import type {
	EnrichedProfileDetail,
	EnrichedProfileDetailEntry,
} from "./invites-types";

export type EnrichedProfileLoaderResult =
	| { success: true; enrichedFields: EnrichedProfileDetail }
	| { success: false; error?: string | undefined };

interface UseEnrichedProfileDetailsParams<TItem> {
	fallbackErrorMessage: string;
	getItemId: (item: TItem) => string;
	loadEnrichedProfile: (item: TItem) => Promise<EnrichedProfileLoaderResult>;
}

interface UseEnrichedProfileDetailsResult<TItem> {
	expandedItemId: string | undefined;
	detailEntries: Record<string, EnrichedProfileDetailEntry>;
	prefetchDetail: (item: TItem) => void;
	toggleExpandedItem: (item: TItem) => void;
}

type DetailEntries = Record<string, EnrichedProfileDetailEntry>;
type DetailRequestStatus = "loading" | "loaded";

interface DetailRequestContext<TItem> {
	item: TItem;
	shouldMarkLoading: boolean;
	fallbackErrorMessage: string;
	getItemId: (item: TItem) => string;
	loadEnrichedProfile: (item: TItem) => Promise<EnrichedProfileLoaderResult>;
	detailRequestStatus: MutableRefObject<Map<string, DetailRequestStatus>>;
	expandedItemIdRef: MutableRefObject<string | undefined>;
	setDetailEntries: Dispatch<SetStateAction<DetailEntries>>;
}

function clearDetailEntry(
	itemId: string,
	setDetailEntries: Dispatch<SetStateAction<DetailEntries>>,
): void {
	setDetailEntries((previous) => {
		const next = { ...previous };
		delete next[itemId];
		return next;
	});
}

function setDetailLoading(
	itemId: string,
	setDetailEntries: Dispatch<SetStateAction<DetailEntries>>,
): void {
	setDetailEntries((previous) => {
		const existing = previous[itemId];
		if (existing?.status === "loading" || existing?.status === "loaded") {
			return previous;
		}
		return { ...previous, [itemId]: { status: "loading" } };
	});
}

function setDetailError(params: {
	itemId: string;
	errorMessage: string;
	setDetailEntries: Dispatch<SetStateAction<DetailEntries>>;
}): void {
	params.setDetailEntries((previous) => ({
		...previous,
		[params.itemId]: { status: "error", error: params.errorMessage },
	}));
}

function setDetailLoaded(params: {
	itemId: string;
	enrichedFields: EnrichedProfileDetail;
	setDetailEntries: Dispatch<SetStateAction<DetailEntries>>;
}): void {
	params.setDetailEntries((previous) => ({
		...previous,
		[params.itemId]: { status: "loaded", data: params.enrichedFields },
	}));
}

function applyDetailFailure(params: {
	itemId: string;
	errorMessage: string;
	expandedItemIdRef: MutableRefObject<string | undefined>;
	setDetailEntries: Dispatch<SetStateAction<DetailEntries>>;
}): void {
	const isExpanded = params.expandedItemIdRef.current === params.itemId;
	if (isExpanded) {
		setDetailError({
			itemId: params.itemId,
			errorMessage: params.errorMessage,
			setDetailEntries: params.setDetailEntries,
		});
		return;
	}
	clearDetailEntry(params.itemId, params.setDetailEntries);
}

function requestDetail<TItem>(context: DetailRequestContext<TItem>): void {
	const itemId = context.getItemId(context.item);
	if (context.shouldMarkLoading) {
		setDetailLoading(itemId, context.setDetailEntries);
	}

	// Prevent duplicate concurrent requests: if an entry exists (in-flight "loading" or
	// cached "loaded"), skip. Otherwise mark "loading" so only one network call runs per
	// itemId. On failure the entry is removed to allow retries; on success it becomes "loaded".
	if (context.detailRequestStatus.current.get(itemId)) {
		return;
	}
	context.detailRequestStatus.current.set(itemId, "loading");

	context
		.loadEnrichedProfile(context.item)
		.then((result) => {
			if (!result.success) {
				context.detailRequestStatus.current.delete(itemId);
				applyDetailFailure({
					itemId,
					errorMessage: result.error ?? context.fallbackErrorMessage,
					expandedItemIdRef: context.expandedItemIdRef,
					setDetailEntries: context.setDetailEntries,
				});
				return;
			}
			context.detailRequestStatus.current.set(itemId, "loaded");
			setDetailLoaded({
				itemId,
				enrichedFields: result.enrichedFields,
				setDetailEntries: context.setDetailEntries,
			});
		})
		.catch(() => {
			context.detailRequestStatus.current.delete(itemId);
			applyDetailFailure({
				itemId,
				errorMessage: context.fallbackErrorMessage,
				expandedItemIdRef: context.expandedItemIdRef,
				setDetailEntries: context.setDetailEntries,
			});
		});
}

export function useEnrichedProfileDetails<TItem>({
	fallbackErrorMessage,
	getItemId,
	loadEnrichedProfile,
}: UseEnrichedProfileDetailsParams<TItem>): UseEnrichedProfileDetailsResult<TItem> {
	const [expandedItemId, setExpandedItemId] = useState<string | undefined>();
	const expandedItemIdRef = useRef<string | undefined>(expandedItemId);
	expandedItemIdRef.current = expandedItemId;
	const [detailEntries, setDetailEntries] = useState<DetailEntries>({});
	const detailRequestStatus = useRef<Map<string, DetailRequestStatus>>(
		new Map(),
	);

	const requestItemDetail = useCallback(
		(item: TItem, shouldMarkLoading: boolean) => {
			requestDetail({
				item,
				shouldMarkLoading,
				fallbackErrorMessage,
				getItemId,
				loadEnrichedProfile,
				detailRequestStatus,
				expandedItemIdRef,
				setDetailEntries,
			});
		},
		[fallbackErrorMessage, getItemId, loadEnrichedProfile],
	);

	const prefetchDetail = useCallback(
		(item: TItem) => requestItemDetail(item, false),
		[requestItemDetail],
	);

	const toggleExpandedItem = useCallback(
		(item: TItem) => {
			const itemId = getItemId(item);
			if (expandedItemIdRef.current === itemId) {
				setExpandedItemId(undefined);
				return;
			}
			setExpandedItemId(itemId);
			requestItemDetail(item, true);
		},
		[getItemId, requestItemDetail],
	);

	return { expandedItemId, detailEntries, prefetchDetail, toggleExpandedItem };
}
