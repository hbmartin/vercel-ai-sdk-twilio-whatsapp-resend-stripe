import { afterEach, describe, expect, it, vi } from "vitest";
import type { FilterListOptions } from "@/modules/external-users";

const VALID_OPTIONS: FilterListOptions = {
	attributeId: "attr-1",
	attributeSlug: "status",
	statuses: [
		{ id: "status-active", title: "Active" },
		{ id: "status-inactive", title: "Inactive" },
	],
};

const ACTIVE_SCOPE = "admin-invites:alice@example.com";
const OTHER_SCOPE = "admin-invites:bob@example.com";

async function loadCacheModule() {
	vi.resetModules();
	return import("@/components/admin/invites/invites-filter-cache");
}

function toCacheEntry(params: {
	cachedAtIso: string;
	payload: unknown;
	scope: string;
	version: number;
}) {
	return JSON.stringify(params);
}

describe("invites-filter-cache", () => {
	afterEach(() => {
		localStorage.clear();
		vi.restoreAllMocks();
	});

	it("returns parsed FilterListOptions for a scoped cache entry", async () => {
		const mod = await loadCacheModule();
		const scopedKey = mod.scopedFilterCacheKey(
			mod.LS_FILTER_LIST_OPTIONS_KEY,
			ACTIVE_SCOPE,
		);

		localStorage.setItem(
			scopedKey,
			toCacheEntry({
				version: mod.FILTER_CACHE_SCHEMA_VERSION,
				scope: mod.normalizeCacheScope(ACTIVE_SCOPE),
				cachedAtIso: new Date().toISOString(),
				payload: VALID_OPTIONS,
			}),
		);

		expect(mod.readCachedFilterListOptions(ACTIVE_SCOPE)).toEqual(
			VALID_OPTIONS,
		);
	});

	it("expires stale scoped filter-list entries based on TTL", async () => {
		const mod = await loadCacheModule();
		const staleDate = new Date(Date.now() - mod.FILTER_CACHE_TTL_MS - 1000);
		const scopedKey = mod.scopedFilterCacheKey(
			mod.LS_FILTER_LIST_OPTIONS_KEY,
			ACTIVE_SCOPE,
		);

		localStorage.setItem(
			scopedKey,
			toCacheEntry({
				version: mod.FILTER_CACHE_SCHEMA_VERSION,
				scope: mod.normalizeCacheScope(ACTIVE_SCOPE),
				cachedAtIso: staleDate.toISOString(),
				payload: VALID_OPTIONS,
			}),
		);

		expect(mod.readCachedFilterListOptions(ACTIVE_SCOPE)).toBeUndefined();
		expect(localStorage.getItem(scopedKey)).toBeNull();
	});

	it("returns undefined when entry scope does not match", async () => {
		const mod = await loadCacheModule();
		const scopedKey = mod.scopedFilterCacheKey(
			mod.LS_FILTER_LIST_OPTIONS_KEY,
			ACTIVE_SCOPE,
		);

		localStorage.setItem(
			scopedKey,
			toCacheEntry({
				version: mod.FILTER_CACHE_SCHEMA_VERSION,
				scope: mod.normalizeCacheScope(OTHER_SCOPE),
				cachedAtIso: new Date().toISOString(),
				payload: VALID_OPTIONS,
			}),
		);

		expect(mod.readCachedFilterListOptions(ACTIVE_SCOPE)).toBeUndefined();
		expect(localStorage.getItem(scopedKey)).toBeNull();
	});

	it("returns cached external status id only when it is valid for current options", async () => {
		const mod = await loadCacheModule();
		const statusKey = mod.scopedFilterCacheKey(
			mod.LS_EXTERNAL_STATUS_FILTER_KEY,
			ACTIVE_SCOPE,
		);

		localStorage.setItem(
			statusKey,
			toCacheEntry({
				version: mod.FILTER_CACHE_SCHEMA_VERSION,
				scope: mod.normalizeCacheScope(ACTIVE_SCOPE),
				cachedAtIso: new Date().toISOString(),
				payload: "status-active",
			}),
		);

		expect(
			mod.readCachedExternalStatusFilter(VALID_OPTIONS, ACTIVE_SCOPE),
		).toBe("status-active");

		localStorage.setItem(
			statusKey,
			toCacheEntry({
				version: mod.FILTER_CACHE_SCHEMA_VERSION,
				scope: mod.normalizeCacheScope(ACTIVE_SCOPE),
				cachedAtIso: new Date().toISOString(),
				payload: "status-removed",
			}),
		);

		expect(
			mod.readCachedExternalStatusFilter(VALID_OPTIONS, ACTIVE_SCOPE),
		).toBe(undefined);
		expect(localStorage.getItem(statusKey)).toBeNull();
	});

	it("keeps cache isolated by scope", async () => {
		const mod = await loadCacheModule();
		mod.cacheFilterListOptions({
			scope: ACTIVE_SCOPE,
			filterListOptions: VALID_OPTIONS,
		});

		expect(mod.readCachedFilterListOptions(ACTIVE_SCOPE)).toEqual(
			VALID_OPTIONS,
		);
		expect(mod.readCachedFilterListOptions(OTHER_SCOPE)).toBeUndefined();
	});

	it("emits updates to subscribers when cache is written through API", async () => {
		const mod = await loadCacheModule();
		const listener = vi.fn();

		const unsubscribe = mod.subscribeCachedFilters(listener, ACTIVE_SCOPE);
		mod.cacheFilterListOptions({
			scope: ACTIVE_SCOPE,
			filterListOptions: VALID_OPTIONS,
		});
		mod.setCachedExternalStatusFilter({
			scope: ACTIVE_SCOPE,
			externalStatusFilter: "status-active",
		});

		expect(listener).toHaveBeenCalledTimes(2);
		expect(mod.getClientSnapshot(ACTIVE_SCOPE)).toEqual({
			filterListOptions: VALID_OPTIONS,
			externalStatusFilter: "status-active",
		});

		unsubscribe();
	});

	it("refreshes snapshot from storage events for matching scope keys", async () => {
		const mod = await loadCacheModule();
		const listener = vi.fn();
		const optionsKey = mod.scopedFilterCacheKey(
			mod.LS_FILTER_LIST_OPTIONS_KEY,
			ACTIVE_SCOPE,
		);

		const unsubscribe = mod.subscribeCachedFilters(listener, ACTIVE_SCOPE);

		localStorage.setItem(
			optionsKey,
			toCacheEntry({
				version: mod.FILTER_CACHE_SCHEMA_VERSION,
				scope: mod.normalizeCacheScope(ACTIVE_SCOPE),
				cachedAtIso: new Date().toISOString(),
				payload: VALID_OPTIONS,
			}),
		);

		window.dispatchEvent(
			new StorageEvent("storage", {
				key: optionsKey,
				newValue: localStorage.getItem(optionsKey),
			}),
		);

		expect(listener).toHaveBeenCalledTimes(1);
		expect(mod.getClientSnapshot(ACTIVE_SCOPE).filterListOptions).toEqual(
			VALID_OPTIONS,
		);

		unsubscribe();
	});

	it("ignores storage events for unrelated scopes", async () => {
		const mod = await loadCacheModule();
		const listener = vi.fn();
		const otherScopeKey = mod.scopedFilterCacheKey(
			mod.LS_FILTER_LIST_OPTIONS_KEY,
			OTHER_SCOPE,
		);

		const unsubscribe = mod.subscribeCachedFilters(listener, ACTIVE_SCOPE);
		localStorage.setItem(
			otherScopeKey,
			toCacheEntry({
				version: mod.FILTER_CACHE_SCHEMA_VERSION,
				scope: mod.normalizeCacheScope(OTHER_SCOPE),
				cachedAtIso: new Date().toISOString(),
				payload: VALID_OPTIONS,
			}),
		);

		window.dispatchEvent(
			new StorageEvent("storage", {
				key: otherScopeKey,
				newValue: localStorage.getItem(otherScopeKey),
			}),
		);

		expect(listener).not.toHaveBeenCalled();
		expect(mod.getClientSnapshot(ACTIVE_SCOPE)).toEqual({
			filterListOptions: undefined,
			externalStatusFilter: undefined,
		});

		unsubscribe();
	});

	it("revalidates stale current status against fresh options and scoped cache", async () => {
		const mod = await loadCacheModule();
		const statusKey = mod.scopedFilterCacheKey(
			mod.LS_EXTERNAL_STATUS_FILTER_KEY,
			ACTIVE_SCOPE,
		);
		localStorage.setItem(
			statusKey,
			toCacheEntry({
				version: mod.FILTER_CACHE_SCHEMA_VERSION,
				scope: mod.normalizeCacheScope(ACTIVE_SCOPE),
				cachedAtIso: new Date().toISOString(),
				payload: "status-inactive",
			}),
		);

		expect(
			mod.revalidateExternalStatusFilter(
				"status-removed",
				VALID_OPTIONS,
				ACTIVE_SCOPE,
			),
		).toBe("status-inactive");
	});

	it("sorts statuses by id on write so reordered upstream data does not cause cache churn", async () => {
		const mod = await loadCacheModule();
		const listener = vi.fn();

		const unsubscribe = mod.subscribeCachedFilters(listener, ACTIVE_SCOPE);

		const reversedOptions: FilterListOptions = {
			...VALID_OPTIONS,
			statuses: [...VALID_OPTIONS.statuses].reverse(),
		};

		mod.cacheFilterListOptions({
			scope: ACTIVE_SCOPE,
			filterListOptions: VALID_OPTIONS,
		});

		const firstSnapshot = mod.getClientSnapshot(ACTIVE_SCOPE).filterListOptions;
		expect(firstSnapshot?.statuses.map((s) => s.id)).toEqual([
			"status-active",
			"status-inactive",
		]);

		mod.cacheFilterListOptions({
			scope: ACTIVE_SCOPE,
			filterListOptions: reversedOptions,
		});

		expect(listener).toHaveBeenCalledTimes(1);

		unsubscribe();
	});

	it("normalizes empty scope values to default scope", async () => {
		const mod = await loadCacheModule();
		expect(mod.normalizeCacheScope("")).toBe(mod.DEFAULT_FILTER_CACHE_SCOPE);
		expect(mod.normalizeCacheScope("   ")).toBe(mod.DEFAULT_FILTER_CACHE_SCOPE);
		expect(mod.normalizeCacheScope(undefined)).toBe(
			mod.DEFAULT_FILTER_CACHE_SCOPE,
		);
	});

	it("getServerSnapshot returns empty cached filters", async () => {
		const mod = await loadCacheModule();
		expect(mod.getServerSnapshot()).toEqual({
			filterListOptions: undefined,
			externalStatusFilter: undefined,
		});
	});

	it("returns undefined for entries with an invalid cachedAtIso", async () => {
		const mod = await loadCacheModule();
		const scopedKey = mod.scopedFilterCacheKey(
			mod.LS_FILTER_LIST_OPTIONS_KEY,
			ACTIVE_SCOPE,
		);

		localStorage.setItem(
			scopedKey,
			toCacheEntry({
				version: mod.FILTER_CACHE_SCHEMA_VERSION,
				scope: mod.normalizeCacheScope(ACTIVE_SCOPE),
				cachedAtIso: "not-a-date",
				payload: VALID_OPTIONS,
			}),
		);

		expect(mod.readCachedFilterListOptions(ACTIVE_SCOPE)).toBeUndefined();
		expect(localStorage.getItem(scopedKey)).toBeNull();
	});

	it("returns undefined and removes key for entries with wrong schema version", async () => {
		const mod = await loadCacheModule();
		const scopedKey = mod.scopedFilterCacheKey(
			mod.LS_FILTER_LIST_OPTIONS_KEY,
			ACTIVE_SCOPE,
		);

		localStorage.setItem(
			scopedKey,
			toCacheEntry({
				version: 999,
				scope: mod.normalizeCacheScope(ACTIVE_SCOPE),
				cachedAtIso: new Date().toISOString(),
				payload: VALID_OPTIONS,
			}),
		);

		expect(mod.readCachedFilterListOptions(ACTIVE_SCOPE)).toBeUndefined();
		expect(localStorage.getItem(scopedKey)).toBeNull();
	});

	it("returns undefined and removes key for unparseable JSON", async () => {
		const mod = await loadCacheModule();
		const scopedKey = mod.scopedFilterCacheKey(
			mod.LS_FILTER_LIST_OPTIONS_KEY,
			ACTIVE_SCOPE,
		);

		localStorage.setItem(scopedKey, "{{not-json}}");

		expect(mod.readCachedFilterListOptions(ACTIVE_SCOPE)).toBeUndefined();
		expect(localStorage.getItem(scopedKey)).toBeNull();
	});

	it("readCachedExternalStatusFilter returns undefined when options are undefined", async () => {
		const mod = await loadCacheModule();
		expect(
			mod.readCachedExternalStatusFilter(undefined, ACTIVE_SCOPE),
		).toBeUndefined();
	});

	it("ignores storage events with null key", async () => {
		const mod = await loadCacheModule();
		const listener = vi.fn();

		const unsubscribe = mod.subscribeCachedFilters(listener, ACTIVE_SCOPE);

		window.dispatchEvent(new StorageEvent("storage", { key: null }));

		expect(listener).not.toHaveBeenCalled();
		unsubscribe();
	});

	it("ignores storage events from a non-localStorage storageArea", async () => {
		const mod = await loadCacheModule();
		const listener = vi.fn();
		const optionsKey = mod.scopedFilterCacheKey(
			mod.LS_FILTER_LIST_OPTIONS_KEY,
			ACTIVE_SCOPE,
		);

		const unsubscribe = mod.subscribeCachedFilters(listener, ACTIVE_SCOPE);

		const event = new StorageEvent("storage", { key: optionsKey });
		Object.defineProperty(event, "storageArea", {
			value: Object.create(Storage.prototype),
		});

		window.dispatchEvent(event);

		expect(listener).not.toHaveBeenCalled();
		unsubscribe();
	});

	it("setCachedExternalStatusFilter clears filter when set to undefined", async () => {
		const mod = await loadCacheModule();
		mod.cacheFilterListOptions({
			scope: ACTIVE_SCOPE,
			filterListOptions: VALID_OPTIONS,
		});
		mod.setCachedExternalStatusFilter({
			scope: ACTIVE_SCOPE,
			externalStatusFilter: "status-active",
		});

		expect(mod.getClientSnapshot(ACTIVE_SCOPE).externalStatusFilter).toBe(
			"status-active",
		);

		mod.setCachedExternalStatusFilter({
			scope: ACTIVE_SCOPE,
			externalStatusFilter: undefined,
		});

		expect(
			mod.getClientSnapshot(ACTIVE_SCOPE).externalStatusFilter,
		).toBeUndefined();
		const statusKey = mod.scopedFilterCacheKey(
			mod.LS_EXTERNAL_STATUS_FILTER_KEY,
			ACTIVE_SCOPE,
		);
		expect(localStorage.getItem(statusKey)).toBeNull();
	});

	it("setCachedExternalStatusFilter ignores status not in current options", async () => {
		const mod = await loadCacheModule();
		mod.cacheFilterListOptions({
			scope: ACTIVE_SCOPE,
			filterListOptions: VALID_OPTIONS,
		});

		mod.setCachedExternalStatusFilter({
			scope: ACTIVE_SCOPE,
			externalStatusFilter: "nonexistent-status",
		});

		expect(
			mod.getClientSnapshot(ACTIVE_SCOPE).externalStatusFilter,
		).toBeUndefined();
	});

	it("revalidateExternalStatusFilter returns undefined when no current and no restored", async () => {
		const mod = await loadCacheModule();

		expect(
			mod.revalidateExternalStatusFilter(
				undefined,
				VALID_OPTIONS,
				ACTIVE_SCOPE,
			),
		).toBeUndefined();
	});

	it("revalidateExternalStatusFilter keeps current when it matches fresh options", async () => {
		const mod = await loadCacheModule();

		expect(
			mod.revalidateExternalStatusFilter(
				"status-active",
				VALID_OPTIONS,
				ACTIVE_SCOPE,
			),
		).toBe("status-active");
	});

	it("cacheFilterListOptions removes stale external status when options change", async () => {
		const mod = await loadCacheModule();
		const listener = vi.fn();
		const unsubscribe = mod.subscribeCachedFilters(listener, ACTIVE_SCOPE);

		mod.cacheFilterListOptions({
			scope: ACTIVE_SCOPE,
			filterListOptions: VALID_OPTIONS,
		});
		mod.setCachedExternalStatusFilter({
			scope: ACTIVE_SCOPE,
			externalStatusFilter: "status-active",
		});

		const narrowedOptions: FilterListOptions = {
			...VALID_OPTIONS,
			statuses: [{ id: "status-new", title: "New" }],
		};
		mod.cacheFilterListOptions({
			scope: ACTIVE_SCOPE,
			filterListOptions: narrowedOptions,
		});

		expect(
			mod.getClientSnapshot(ACTIVE_SCOPE).externalStatusFilter,
		).toBeUndefined();

		unsubscribe();
	});

	it("does not emit when snapshot is unchanged", async () => {
		const mod = await loadCacheModule();
		const listener = vi.fn();
		const unsubscribe = mod.subscribeCachedFilters(listener, ACTIVE_SCOPE);

		mod.cacheFilterListOptions({
			scope: ACTIVE_SCOPE,
			filterListOptions: VALID_OPTIONS,
		});
		expect(listener).toHaveBeenCalledTimes(1);

		mod.cacheFilterListOptions({
			scope: ACTIVE_SCOPE,
			filterListOptions: VALID_OPTIONS,
		});
		expect(listener).toHaveBeenCalledTimes(1);

		unsubscribe();
	});

	it("cleans up store when last listener unsubscribes and re-creates on new subscribe", async () => {
		const mod = await loadCacheModule();
		const listenerA = vi.fn();
		const listenerB = vi.fn();

		const unsubA = mod.subscribeCachedFilters(listenerA, ACTIVE_SCOPE);
		const unsubB = mod.subscribeCachedFilters(listenerB, ACTIVE_SCOPE);

		mod.cacheFilterListOptions({
			scope: ACTIVE_SCOPE,
			filterListOptions: VALID_OPTIONS,
		});
		expect(listenerA).toHaveBeenCalledTimes(1);
		expect(listenerB).toHaveBeenCalledTimes(1);

		unsubA();
		unsubB();

		localStorage.clear();

		const freshSnapshot = mod.getClientSnapshot(ACTIVE_SCOPE);
		expect(freshSnapshot.filterListOptions).toBeUndefined();
	});

	it("tolerates localStorage.getItem throwing", async () => {
		const mod = await loadCacheModule();
		vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
			throw new Error("storage access denied");
		});

		expect(mod.readCachedFilterListOptions(ACTIVE_SCOPE)).toBeUndefined();
	});

	it("tolerates localStorage.setItem throwing and still updates in-memory snapshot", async () => {
		const mod = await loadCacheModule();
		vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
			throw new Error("quota exceeded");
		});

		mod.cacheFilterListOptions({
			scope: ACTIVE_SCOPE,
			filterListOptions: VALID_OPTIONS,
		});

		expect(mod.getClientSnapshot(ACTIVE_SCOPE).filterListOptions).toEqual(
			VALID_OPTIONS,
		);
	});

	it("tolerates localStorage.removeItem throwing", async () => {
		const mod = await loadCacheModule();
		const scopedKey = mod.scopedFilterCacheKey(
			mod.LS_FILTER_LIST_OPTIONS_KEY,
			ACTIVE_SCOPE,
		);
		localStorage.setItem(scopedKey, "{{bad-json}}");

		vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
			throw new Error("remove denied");
		});

		expect(mod.readCachedFilterListOptions(ACTIVE_SCOPE)).toBeUndefined();
	});
});
