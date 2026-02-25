import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import type { CachePolicy } from "@/modules/kernel/application/ports/cache-policy";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import { createDefaultClock } from "@/modules/kernel/infrastructure/default-ports";

interface CacheEntry {
	value: unknown;
	expiresAt: number;
}

interface InMemoryCacheGatewayOptions {
	clock?: Clock;
}

export function createInMemoryCacheGateway(
	options: InMemoryCacheGatewayOptions = {},
): CacheGateway {
	const store = new Map<string, CacheEntry>();
	const clock = options.clock ?? createDefaultClock();
	const nowMs = () => clock.now().getTime();

	return {
		get<TParams, TValue>(
			policy: CachePolicy<TParams, TValue>,
			params: TParams,
		): Promise<TValue | null> {
			const key = policy.buildKey(params);
			const entry = store.get(key);

			if (!entry || entry.expiresAt <= nowMs()) {
				if (entry) {
					store.delete(key);
				}
				return Promise.resolve(null);
			}

			const parseResult = policy.schema.safeParse(entry.value);
			if (parseResult.success) {
				return Promise.resolve(parseResult.data);
			}

			store.delete(key);
			return Promise.resolve(null);
		},
		set<TParams, TValue>(
			policy: CachePolicy<TParams, TValue>,
			params: TParams,
			value: TValue,
		): Promise<void> {
			const key = policy.buildKey(params);
			const expiresAt = nowMs() + policy.ttlSeconds * 1000;

			store.set(key, { value, expiresAt });
			return Promise.resolve();
		},
		delete<TParams, TValue>(
			policy: CachePolicy<TParams, TValue>,
			params: TParams,
		): Promise<void> {
			const key = policy.buildKey(params);
			store.delete(key);
			return Promise.resolve();
		},
	};
}
