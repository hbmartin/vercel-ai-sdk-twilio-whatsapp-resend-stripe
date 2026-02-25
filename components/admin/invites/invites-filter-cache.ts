import { useCallback, useSyncExternalStore } from "react";
import { z } from "zod";
import {
	type FilterListOptions,
	type FilterListStatus,
	filterListOptionsSchema,
} from "@/modules/external-users/shared";
import { createClientLogger } from "@/modules/kernel/observability/client-logger";

type ExternalStatusId = FilterListStatus["id"];

export const LS_FILTER_LIST_OPTIONS_KEY = "invites:filterListOptions";
export const LS_EXTERNAL_STATUS_FILTER_KEY = "invites:externalStatusFilter";
export const FILTER_CACHE_SCHEMA_VERSION = 1;
export const FILTER_CACHE_TTL_MS = 12 * 60 * 60 * 1000;
export const DEFAULT_FILTER_CACHE_SCOPE = "anonymous";

const logger = createClientLogger("admin.invites.filter-cache");

const cacheEntryBaseSchema = z.object({
	version: z.literal(FILTER_CACHE_SCHEMA_VERSION),
	scope: z.string().min(1),
	cachedAtIso: z.string().datetime(),
});

const filterListOptionsCacheEntrySchema = cacheEntryBaseSchema.extend({
	payload: filterListOptionsSchema,
});

const externalStatusCacheEntrySchema = cacheEntryBaseSchema.extend({
	payload: z.string().min(1),
});

interface CacheStoreState {
	snapshot: CachedFilters;
	listeners: Set<() => void>;
	detachStorageListener: (() => void) | undefined;
}

interface ScopedCacheEntry<T> {
	cachedAtIso: string;
	payload: T;
	scope: string;
	version: number;
}

const cacheStores = new Map<string, CacheStoreState>();

export interface CachedFilters {
	filterListOptions: FilterListOptions | undefined;
	externalStatusFilter: ExternalStatusId | undefined;
}

const EMPTY_CACHED_FILTERS: CachedFilters = {
	filterListOptions: undefined,
	externalStatusFilter: undefined,
};

export function getServerSnapshot(): CachedFilters {
	return EMPTY_CACHED_FILTERS;
}

export function normalizeCacheScope(scope: string | undefined): string {
	const trimmed = scope?.trim();
	return trimmed && trimmed.length > 0 ? trimmed : DEFAULT_FILTER_CACHE_SCOPE;
}

export function scopedFilterCacheKey(
	baseKey: string,
	scope: string | undefined,
): string {
	return `${baseKey}:${encodeURIComponent(normalizeCacheScope(scope))}`;
}

function getCurrentIsoTimestamp(): string {
	return new Date().toISOString();
}

function isExpired(cachedAtIso: string): boolean {
	const cachedAt = new Date(cachedAtIso).getTime();
	if (Number.isNaN(cachedAt)) {
		return true;
	}
	// biome-ignore lint/complexity/useDateNow: Use project rule to avoid Date.now() in app code.
	const ageMs = new Date().getTime() - cachedAt;
	return ageMs > FILTER_CACHE_TTL_MS;
}

function sortStatusesByTitle(options: FilterListOptions): FilterListOptions {
	const sorted = [...options.statuses].sort((a, b) =>
		a.title < b.title ? -1 : a.title > b.title ? 1 : 0,
	);
	return { ...options, statuses: sorted };
}

function areFilterOptionsEqual(
	left: FilterListOptions | undefined,
	right: FilterListOptions | undefined,
): boolean {
	if (!(left && right)) {
		return left === right;
	}
	if (
		left.attributeId !== right.attributeId ||
		left.attributeSlug !== right.attributeSlug ||
		left.statuses.length !== right.statuses.length
	) {
		return false;
	}

	return left.statuses.every((status, index) => {
		const counterpart = right.statuses[index];
		return (
			counterpart !== undefined &&
			status.id === counterpart.id &&
			status.title === counterpart.title
		);
	});
}

function areSnapshotsEqual(left: CachedFilters, right: CachedFilters): boolean {
	return (
		areFilterOptionsEqual(left.filterListOptions, right.filterListOptions) &&
		left.externalStatusFilter === right.externalStatusFilter
	);
}

function removeCacheKey(storageKey: string): void {
	try {
		localStorage.removeItem(storageKey);
	} catch (error) {
		logger.warn({
			event: "invites.filter_cache.remove.failed",
			details: {
				storageKey,
				error: error instanceof Error ? error.message : String(error),
			},
		});
	}
}

function readRawStorageValue(storageKey: string): string | undefined {
	try {
		const raw = localStorage.getItem(storageKey);
		return raw ?? undefined;
	} catch (error) {
		logger.warn({
			event: "invites.filter_cache.read.failed",
			details: {
				storageKey,
				error: error instanceof Error ? error.message : String(error),
			},
		});
		return undefined;
	}
}

function writeRawStorageValue(storageKey: string, value: string): void {
	try {
		localStorage.setItem(storageKey, value);
	} catch (error) {
		logger.warn({
			event: "invites.filter_cache.write.failed",
			details: {
				storageKey,
				error: error instanceof Error ? error.message : String(error),
			},
		});
	}
}

function readScopedCacheEntry<T>(params: {
	normalizedScope: string;
	parseErrorEvent: string;
	raw: string;
	schema: z.ZodType<ScopedCacheEntry<T>>;
	storageKey: string;
}): T | undefined {
	try {
		const parsed = params.schema.safeParse(JSON.parse(params.raw));
		if (!parsed.success) {
			removeCacheKey(params.storageKey);
			return undefined;
		}
		if (
			parsed.data.scope !== params.normalizedScope ||
			isExpired(parsed.data.cachedAtIso)
		) {
			removeCacheKey(params.storageKey);
			return undefined;
		}
		return parsed.data.payload;
	} catch (error) {
		logger.warn({
			event: params.parseErrorEvent,
			details: {
				storageKey: params.storageKey,
				error: error instanceof Error ? error.message : String(error),
			},
		});
		removeCacheKey(params.storageKey);
		return undefined;
	}
}

function readScopedFilterListOptions(
	scope: string | undefined,
): FilterListOptions | undefined {
	const normalizedScope = normalizeCacheScope(scope);
	const storageKey = scopedFilterCacheKey(LS_FILTER_LIST_OPTIONS_KEY, scope);
	const raw = readRawStorageValue(storageKey);

	if (!raw) {
		return undefined;
	}

	return readScopedCacheEntry({
		normalizedScope,
		parseErrorEvent: "invites.filter_cache.parse_filter_options.failed",
		raw,
		schema: filterListOptionsCacheEntrySchema,
		storageKey,
	});
}

function readScopedExternalStatusFilter(
	options: FilterListOptions | undefined,
	scope: string | undefined,
): ExternalStatusId | undefined {
	if (!options) {
		return undefined;
	}

	const normalizedScope = normalizeCacheScope(scope);
	const storageKey = scopedFilterCacheKey(LS_EXTERNAL_STATUS_FILTER_KEY, scope);
	const raw = readRawStorageValue(storageKey);

	if (!raw) {
		return undefined;
	}

	const id = readScopedCacheEntry({
		normalizedScope,
		parseErrorEvent: "invites.filter_cache.parse_external_status.failed",
		raw,
		schema: externalStatusCacheEntrySchema,
		storageKey,
	});
	if (!(id && options.statuses.some((status) => status.id === id))) {
		removeCacheKey(storageKey);
		return undefined;
	}
	return id;
}

function loadSnapshot(scope: string | undefined): CachedFilters {
	const options = readScopedFilterListOptions(scope);
	return {
		filterListOptions: options,
		externalStatusFilter: readScopedExternalStatusFilter(options, scope),
	};
}

function getCacheStore(scope: string | undefined): CacheStoreState {
	const normalizedScope = normalizeCacheScope(scope);
	const existing = cacheStores.get(normalizedScope);
	if (existing) {
		return existing;
	}

	const created: CacheStoreState = {
		snapshot: loadSnapshot(normalizedScope),
		listeners: new Set(),
		detachStorageListener: undefined,
	};
	cacheStores.set(normalizedScope, created);
	return created;
}

function emit(store: CacheStoreState): void {
	for (const listener of store.listeners) {
		listener();
	}
}

function setStoreSnapshot(
	scope: string | undefined,
	next: CachedFilters,
): void {
	const store = getCacheStore(scope);
	if (areSnapshotsEqual(store.snapshot, next)) {
		return;
	}
	store.snapshot = next;
	emit(store);
}

function refreshStoreFromStorage(scope: string | undefined): void {
	setStoreSnapshot(scope, loadSnapshot(scope));
}

export function getClientSnapshot(scope?: string): CachedFilters {
	if (typeof window === "undefined") {
		return EMPTY_CACHED_FILTERS;
	}
	return getCacheStore(scope).snapshot;
}

export function subscribeCachedFilters(
	onStoreChange: () => void,
	scope?: string,
): () => void {
	if (typeof window === "undefined") {
		return () => undefined;
	}

	const normalizedScope = normalizeCacheScope(scope);
	const store = getCacheStore(normalizedScope);
	store.listeners.add(onStoreChange);

	if (!store.detachStorageListener) {
		const filterListOptionsKey = scopedFilterCacheKey(
			LS_FILTER_LIST_OPTIONS_KEY,
			normalizedScope,
		);
		const externalStatusKey = scopedFilterCacheKey(
			LS_EXTERNAL_STATUS_FILTER_KEY,
			normalizedScope,
		);
		const onStorage = (event: StorageEvent) => {
			if (!event.key) {
				return;
			}
			if (event.storageArea && event.storageArea !== localStorage) {
				return;
			}
			if (
				event.key !== filterListOptionsKey &&
				event.key !== externalStatusKey
			) {
				return;
			}
			refreshStoreFromStorage(normalizedScope);
		};
		window.addEventListener("storage", onStorage);
		store.detachStorageListener = () => {
			window.removeEventListener("storage", onStorage);
		};
	}

	return () => {
		const activeStore = getCacheStore(normalizedScope);
		activeStore.listeners.delete(onStoreChange);
		if (
			activeStore.listeners.size === 0 &&
			activeStore.detachStorageListener !== undefined
		) {
			activeStore.detachStorageListener();
			activeStore.detachStorageListener = undefined;
			cacheStores.delete(normalizedScope);
		}
	};
}

export function useCachedFilters(scope?: string): CachedFilters {
	const subscribe = useCallback(
		(listener: () => void) => subscribeCachedFilters(listener, scope),
		[scope],
	);
	const getSnapshot = useCallback(() => getClientSnapshot(scope), [scope]);
	return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

function persistScopedFilterListOptions(
	filterListOptions: FilterListOptions,
	scope: string | undefined,
): void {
	const normalizedScope = normalizeCacheScope(scope);
	const storageKey = scopedFilterCacheKey(LS_FILTER_LIST_OPTIONS_KEY, scope);
	writeRawStorageValue(
		storageKey,
		JSON.stringify({
			version: FILTER_CACHE_SCHEMA_VERSION,
			scope: normalizedScope,
			cachedAtIso: getCurrentIsoTimestamp(),
			payload: filterListOptions,
		}),
	);
}

function persistScopedExternalStatusFilter(
	externalStatusFilter: ExternalStatusId,
	scope: string | undefined,
): void {
	const normalizedScope = normalizeCacheScope(scope);
	const storageKey = scopedFilterCacheKey(LS_EXTERNAL_STATUS_FILTER_KEY, scope);
	writeRawStorageValue(
		storageKey,
		JSON.stringify({
			version: FILTER_CACHE_SCHEMA_VERSION,
			scope: normalizedScope,
			cachedAtIso: getCurrentIsoTimestamp(),
			payload: externalStatusFilter,
		}),
	);
}

function removeScopedExternalStatusFilter(scope: string | undefined): void {
	removeCacheKey(scopedFilterCacheKey(LS_EXTERNAL_STATUS_FILTER_KEY, scope));
}

export function cacheFilterListOptions(params: {
	filterListOptions: FilterListOptions;
	scope?: string;
}): void {
	const normalized = sortStatusesByTitle(params.filterListOptions);
	persistScopedFilterListOptions(normalized, params.scope);
	const currentStatus = getCacheStore(params.scope).snapshot
		.externalStatusFilter;
	const nextStatus = revalidateExternalStatusFilter(
		currentStatus,
		normalized,
		params.scope,
	);

	if (!nextStatus) {
		removeScopedExternalStatusFilter(params.scope);
	}

	setStoreSnapshot(params.scope, {
		filterListOptions: normalized,
		externalStatusFilter: nextStatus,
	});
}

export function setCachedExternalStatusFilter(params: {
	externalStatusFilter: ExternalStatusId | undefined;
	scope?: string;
}): void {
	const store = getCacheStore(params.scope);
	const filterListOptions = store.snapshot.filterListOptions;
	const nextStatus =
		params.externalStatusFilter &&
		filterListOptions?.statuses.some(
			(status) => status.id === params.externalStatusFilter,
		)
			? params.externalStatusFilter
			: undefined;

	if (nextStatus) {
		persistScopedExternalStatusFilter(nextStatus, params.scope);
	} else {
		removeScopedExternalStatusFilter(params.scope);
	}

	setStoreSnapshot(params.scope, {
		filterListOptions,
		externalStatusFilter: nextStatus,
	});
}

export function readCachedFilterListOptions(
	scope?: string,
): FilterListOptions | undefined {
	return readScopedFilterListOptions(scope);
}

export function readCachedExternalStatusFilter(
	options: FilterListOptions | undefined,
	scope?: string,
): ExternalStatusId | undefined {
	return readScopedExternalStatusFilter(options, scope);
}

export function revalidateExternalStatusFilter(
	current: ExternalStatusId | undefined,
	freshOptions: FilterListOptions,
	scope?: string,
): ExternalStatusId | undefined {
	const validIds = new Set(freshOptions.statuses.map((s) => s.id));
	if (current && validIds.has(current)) {
		return current;
	}
	const restored = readCachedExternalStatusFilter(freshOptions, scope);
	if (restored) {
		return restored;
	}
	return undefined;
}
