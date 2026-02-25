import type { CachePolicy } from "@/modules/kernel/application/ports/cache-policy";
import type { UserId } from "@/modules/kernel/domain";
import {
	type UpcomingEventsFeed,
	upcomingEventsFeedSchema,
} from "../../domain";

export interface UpcomingEventsCacheParams {
	userId: UserId;
}

export const upcomingEventsCachePolicy: CachePolicy<
	UpcomingEventsCacheParams,
	UpcomingEventsFeed
> = {
	name: "events.upcoming_feed",
	ttlSeconds: 300,
	buildKey: (params) => `events:upcoming:${params.userId}`,
	schema: upcomingEventsFeedSchema,
	shouldCache: (value) => value !== null && value.events.length > 0,
};
