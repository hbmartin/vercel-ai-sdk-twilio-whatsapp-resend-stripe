import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	asEventExternalRef,
	asEventExternalSource,
} from "@/modules/events/domain";
import {
	assignDeterministicEventIds,
	createEventsPortAttio,
} from "@/modules/events/infrastructure/attio/events-port-attio";
import { asUserId } from "@/modules/kernel/domain";

function defaultExtractRecordId(record: {
	id?:
		| string
		| {
				record_id?: string;
		  };
}): string | undefined {
	if (typeof record.id === "string") {
		return record.id;
	}
	return record.id?.record_id;
}

function defaultGetFirstValue(
	record: {
		values?: Record<string, unknown[]>;
	},
	attributeSlug: string,
): unknown {
	return record.values?.[attributeSlug]?.[0];
}

const mocks = vi.hoisted(() => {
	const recordsQuery = vi.fn();
	const createAttioSdk = vi.fn();
	const extractRecordId = vi.fn(defaultExtractRecordId);
	const getFirstValue = vi.fn(defaultGetFirstValue);

	return {
		recordsQuery,
		createAttioSdk,
		extractRecordId,
		getFirstValue,
	};
});

vi.mock("attio-ts-sdk", () => ({
	createAttioSdk: mocks.createAttioSdk,
	extractRecordId: mocks.extractRecordId,
	getFirstValue: mocks.getFirstValue,
}));

const testClock = {
	now: () => new Date("2026-03-01T09:00:00.000Z"),
};

interface BuildRecordParams {
	recordId: string;
	projectName?: string;
	eventDate?: string;
	eventStartTime?: string;
	venueName?: string;
	eventCity?: string;
	capacityTotal?: number;
	currentRsvpCount?: number;
}

function buildRecord(params: BuildRecordParams) {
	return {
		id: { record_id: params.recordId },
		values: {
			project_name: params.projectName
				? [{ value: params.projectName }]
				: ([] as unknown[]),
			event_date: params.eventDate
				? [{ value: params.eventDate }]
				: ([] as unknown[]),
			event_start_time: params.eventStartTime
				? [{ value: params.eventStartTime }]
				: ([] as unknown[]),
			venue_name: params.venueName
				? [{ value: params.venueName }]
				: ([] as unknown[]),
			event_city: params.eventCity
				? [{ option: { title: params.eventCity } }]
				: ([] as unknown[]),
			capacity_total:
				params.capacityTotal !== undefined
					? [{ value: params.capacityTotal }]
					: ([] as unknown[]),
			current_rsvp_count:
				params.currentRsvpCount !== undefined
					? [{ value: params.currentRsvpCount }]
					: ([] as unknown[]),
		},
	};
}

function setupSdkMock() {
	mocks.createAttioSdk.mockReturnValue({
		records: {
			query: mocks.recordsQuery,
		},
	});
}

function findLogEntry(calls: unknown[][], eventName: string): unknown {
	for (const call of calls) {
		const candidate = call[0];
		if (
			candidate &&
			typeof candidate === "object" &&
			"event" in candidate &&
			candidate.event === eventName
		) {
			return candidate;
		}
	}
	return;
}

describe("createEventsPortAttio", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		setupSdkMock();
		mocks.extractRecordId.mockImplementation(defaultExtractRecordId);
		mocks.getFirstValue.mockImplementation(defaultGetFirstValue);
		mocks.recordsQuery.mockResolvedValue([]);
	});

	it("creates the SDK with api key and throwOnError", async () => {
		const port = createEventsPortAttio({
			apiKey: "attio-api-key",
			eventsObjectId: "attio-events-object-id",
			clock: testClock,
		});

		await port.listUpcomingEvents({ userId: asUserId("user-1") });

		expect(mocks.createAttioSdk).toHaveBeenCalledWith({
			config: {
				apiKey: "attio-api-key",
				throwOnError: true,
			},
		});
	});

	it("queries records from the configured object id", async () => {
		mocks.recordsQuery.mockResolvedValue([
			buildRecord({
				recordId: "event-1",
				projectName: "Founder Dinner",
				eventDate: "2026-03-20",
				eventStartTime: "7:00 PM",
			}),
		]);
		const port = createEventsPortAttio({
			apiKey: "attio-api-key",
			eventsObjectId: "attio-events-object-id",
			clock: testClock,
		});

		await port.listUpcomingEvents({ userId: asUserId("user-1") });

		expect(mocks.recordsQuery).toHaveBeenCalledWith(
			expect.objectContaining({
				object: "attio-events-object-id",
				paginate: true,
				limit: 100,
			}),
		);
	});

	it("maps Attio records into event payload shape", async () => {
		mocks.recordsQuery.mockResolvedValue([
			buildRecord({
				recordId: "event-1",
				projectName: "Founder Dinner",
				eventDate: "2026-03-20",
				eventStartTime: "7:00 PM",
				venueName: "Sovereign Club",
				eventCity: "Austin",
				capacityTotal: 20,
				currentRsvpCount: 5,
			}),
		]);
		const port = createEventsPortAttio({
			apiKey: "attio-api-key",
			eventsObjectId: "attio-events-object-id",
			clock: testClock,
		});

		const feed = await port.listUpcomingEvents({ userId: asUserId("user-1") });
		const [event] = feed.events;

		expect(feed.platform).toBe("Sovereign Community");
		expect(feed.section).toBe("Experiences");
		expect(feed.description).toContain("synced from Attio");
		expect(event).toMatchObject({
			externalSource: "attio",
			externalRef: "event-1",
			title: "Founder Dinner",
			schedule: "scheduled",
			date: "2026-03-20",
			time: "19:00",
			datetime: "2026-03-20T19:00:00",
			venue: {
				name: "Sovereign Club",
				city: "Austin",
				state: "N/A",
			},
			guests: 20,
			status: "rsvp_available",
		});
	});

	it("filters out past records but keeps undated records", async () => {
		mocks.recordsQuery.mockResolvedValue([
			buildRecord({
				recordId: "past-event",
				projectName: "Past Event",
				eventDate: "2026-02-20",
			}),
			buildRecord({
				recordId: "future-event",
				projectName: "Future Event",
				eventDate: "2026-03-21",
			}),
			buildRecord({
				recordId: "undated-event",
				projectName: "Undated Event",
			}),
		]);
		const port = createEventsPortAttio({
			apiKey: "attio-api-key",
			eventsObjectId: "attio-events-object-id",
			clock: testClock,
		});

		const feed = await port.listUpcomingEvents({ userId: asUserId("user-1") });

		expect(feed.events).toHaveLength(2);
		expect(feed.events.map((event) => event.externalRef)).toEqual([
			"future-event",
			"undated-event",
		]);
		const undatedEvent = feed.events.find(
			(event) => event.externalRef === "undated-event",
		);
		expect(undatedEvent?.schedule).toBe("unscheduled");
		expect(undatedEvent?.date).toBeUndefined();
		expect(undatedEvent?.datetime).toBeUndefined();
	});

	it("skips malformed records without aborting the full feed", async () => {
		mocks.recordsQuery.mockResolvedValue([
			buildRecord({
				recordId: "bad-event",
				projectName: "Bad Event",
				eventDate: "2026-03-22",
			}),
			buildRecord({
				recordId: "good-event",
				projectName: "Good Event",
				eventDate: "2026-03-23",
				eventCity: "Austin",
			}),
		]);
		mocks.getFirstValue.mockImplementation((record: unknown, attributeSlug) => {
			const recordId = (() => {
				if (typeof record !== "object" || record === null) {
					return;
				}
				const id = Reflect.get(record, "id");
				if (typeof id !== "object" || id === null) {
					return;
				}
				const candidate = Reflect.get(id, "record_id");
				return typeof candidate === "string" ? candidate : undefined;
			})();
			if (recordId === "bad-event" && attributeSlug === "event_city") {
				throw new Error(
					'Invalid API response: attribute "event_city" value mismatch',
				);
			}
			if (typeof record !== "object" || record === null) {
				return;
			}
			const values = Reflect.get(record, "values");
			if (typeof values !== "object" || values === null) {
				return;
			}
			const attributeValues = Reflect.get(values, attributeSlug);
			return Array.isArray(attributeValues) ? attributeValues[0] : undefined;
		});
		const logger = {
			debug: vi.fn(),
			info: vi.fn(),
			warn: vi.fn(),
			error: vi.fn(),
		};
		const port = createEventsPortAttio({
			apiKey: "attio-api-key",
			eventsObjectId: "attio-events-object-id",
			clock: testClock,
			logger,
		});

		const feed = await port.listUpcomingEvents({ userId: asUserId("user-1") });

		expect(feed.events).toHaveLength(1);
		expect(feed.events[0]?.externalRef).toBe("good-event");
		expect(
			findLogEntry(
				logger.warn.mock.calls,
				"events.attio.list_upcoming_events_record_mapping_failed",
			),
		).toBeDefined();
	});

	it("falls back to time TBD and midnight datetime when start time is missing", async () => {
		mocks.recordsQuery.mockResolvedValue([
			buildRecord({
				recordId: "event-no-time",
				projectName: "No Time Event",
				eventDate: "2026-03-22",
			}),
		]);
		const port = createEventsPortAttio({
			apiKey: "attio-api-key",
			eventsObjectId: "attio-events-object-id",
			clock: testClock,
		});

		const feed = await port.listUpcomingEvents({ userId: asUserId("user-1") });
		const [event] = feed.events;

		expect(event?.time).toBe("TBD");
		expect(event?.datetime).toBe("2026-03-22T00:00:00");
	});

	it("parses 12-hour times for midnight and noon", async () => {
		mocks.recordsQuery.mockResolvedValue([
			buildRecord({
				recordId: "midnight-event",
				projectName: "Midnight Event",
				eventDate: "2026-03-22",
				eventStartTime: "12:05 AM",
			}),
			buildRecord({
				recordId: "noon-event",
				projectName: "Noon Event",
				eventDate: "2026-03-23",
				eventStartTime: "12:05 PM",
			}),
		]);
		const port = createEventsPortAttio({
			apiKey: "attio-api-key",
			eventsObjectId: "attio-events-object-id",
			clock: testClock,
		});

		const feed = await port.listUpcomingEvents({ userId: asUserId("user-1") });
		const midnightEvent = feed.events.find(
			(event) => event.externalRef === "midnight-event",
		);
		const noonEvent = feed.events.find(
			(event) => event.externalRef === "noon-event",
		);

		expect(midnightEvent?.time).toBe("00:05");
		expect(midnightEvent?.datetime).toBe("2026-03-22T00:05:00");
		expect(noonEvent?.time).toBe("12:05");
		expect(noonEvent?.datetime).toBe("2026-03-23T12:05:00");
	});

	it("falls back to TBD when start time is invalid", async () => {
		mocks.recordsQuery.mockResolvedValue([
			buildRecord({
				recordId: "invalid-time-event",
				projectName: "Invalid Time Event",
				eventDate: "2026-03-22",
				eventStartTime: "25:99",
			}),
		]);
		const port = createEventsPortAttio({
			apiKey: "attio-api-key",
			eventsObjectId: "attio-events-object-id",
			clock: testClock,
		});

		const feed = await port.listUpcomingEvents({ userId: asUserId("user-1") });
		const [event] = feed.events;
		expect(event?.time).toBe("TBD");
		expect(event?.datetime).toBe("2026-03-22T00:00:00");
	});

	it("keeps capacity undefined when source field is missing", async () => {
		mocks.recordsQuery.mockResolvedValue([
			buildRecord({
				recordId: "no-capacity",
				projectName: "No Capacity Event",
				eventDate: "2026-03-24",
			}),
		]);
		const port = createEventsPortAttio({
			apiKey: "attio-api-key",
			eventsObjectId: "attio-events-object-id",
			clock: testClock,
		});

		const feed = await port.listUpcomingEvents({ userId: asUserId("user-1") });
		expect(feed.events[0]?.guests).toBeUndefined();
	});
	it("maps status to sold_out when counts show event is full", async () => {
		mocks.recordsQuery.mockResolvedValue([
			buildRecord({
				recordId: "sold-out",
				projectName: "Sold Out Event",
				eventDate: "2026-03-22",
				capacityTotal: 10,
				currentRsvpCount: 10,
			}),
			buildRecord({
				recordId: "no-counts",
				projectName: "No Counts Event",
				eventDate: "2026-03-23",
			}),
		]);
		const port = createEventsPortAttio({
			apiKey: "attio-api-key",
			eventsObjectId: "attio-events-object-id",
			clock: testClock,
		});

		const feed = await port.listUpcomingEvents({ userId: asUserId("user-1") });
		const soldOut = feed.events.find(
			(event) => event.externalRef === "sold-out",
		);
		const fallback = feed.events.find(
			(event) => event.externalRef === "no-counts",
		);

		expect(soldOut?.status).toBe("sold_out");
		expect(fallback?.status).toBe("rsvp_available");
	});

	it("assigns deterministic ids and resolves collisions with linear probing", () => {
		const draft = [
			{
				externalSource: asEventExternalSource("attio"),
				externalRef: asEventExternalRef("event-a"),
				title: "Event A",
				date: "2026-03-20",
				time: "19:00",
				datetime: "2026-03-20T19:00:00",
				venue: { name: "Venue", city: "Austin", state: "N/A" },
				guests: 10,
				status: "rsvp_available",
			},
			{
				externalSource: asEventExternalSource("attio"),
				externalRef: asEventExternalRef("event-b"),
				title: "Event B",
				date: "2026-03-21",
				time: "19:00",
				datetime: "2026-03-21T19:00:00",
				venue: { name: "Venue", city: "Austin", state: "N/A" },
				guests: 12,
				status: "rsvp_available",
			},
			{
				externalSource: asEventExternalSource("attio"),
				externalRef: asEventExternalRef("event-c"),
				title: "Event C",
				date: "2026-03-22",
				time: "19:00",
				datetime: "2026-03-22T19:00:00",
				venue: { name: "Venue", city: "Austin", state: "N/A" },
				guests: 8,
				status: "rsvp_available",
			},
		];
		const events = assignDeterministicEventIds(draft, () => 500);

		expect(events.map((event) => event.id)).toEqual([500, 501, 502]);
	});

	it("returns success no-op for a known event id", async () => {
		mocks.recordsQuery.mockResolvedValue([
			buildRecord({
				recordId: "event-1",
				projectName: "Founder Dinner",
				eventDate: "2026-03-20",
			}),
		]);
		const port = createEventsPortAttio({
			apiKey: "attio-api-key",
			eventsObjectId: "attio-events-object-id",
			clock: testClock,
		});
		const feed = await port.listUpcomingEvents({ userId: asUserId("user-1") });
		const [event] = feed.events;
		expect(event).toBeDefined();
		if (!event) {
			return;
		}

		const result = await port.rsvpToEvent({
			userId: asUserId("user-1"),
			eventId: event.id,
		});

		expect(result).toEqual({
			outcome: "success",
			event,
		});
	});

	it("returns not_found for an unknown event id", async () => {
		mocks.recordsQuery.mockResolvedValue([
			buildRecord({
				recordId: "event-1",
				projectName: "Founder Dinner",
				eventDate: "2026-03-20",
			}),
		]);
		const port = createEventsPortAttio({
			apiKey: "attio-api-key",
			eventsObjectId: "attio-events-object-id",
			clock: testClock,
		});

		const result = await port.rsvpToEvent({
			userId: asUserId("user-1"),
			eventId: 999_999,
		});

		expect(result).toEqual({
			outcome: "not_found",
			eventId: 999_999,
		});
	});

	it("logs list lifecycle metrics including skipped and excluded records", async () => {
		mocks.recordsQuery.mockResolvedValue([
			buildRecord({
				recordId: "future-event",
				projectName: "Future Event",
				eventDate: "2026-03-20",
			}),
			buildRecord({
				recordId: "past-event",
				projectName: "Past Event",
				eventDate: "2026-02-20",
			}),
			buildRecord({
				recordId: "missing-date",
				projectName: "Missing Date",
			}),
		]);
		const logger = {
			debug: vi.fn(),
			info: vi.fn(),
			warn: vi.fn(),
			error: vi.fn(),
		};
		const port = createEventsPortAttio({
			apiKey: "attio-api-key",
			eventsObjectId: "attio-events-object-id",
			clock: testClock,
			logger,
		});

		await port.listUpcomingEvents({ userId: asUserId("user-1") });

		expect(
			findLogEntry(
				logger.info.mock.calls,
				"events.attio.list_upcoming_events_started",
			),
		).toBeDefined();
		expect(
			findLogEntry(
				logger.info.mock.calls,
				"events.attio.list_upcoming_events_query_completed",
			),
		).toBeDefined();
		const mappedLog = findLogEntry(
			logger.info.mock.calls,
			"events.attio.list_upcoming_events_mapped",
		);
		expect(mappedLog).toMatchObject({
			details: {
				recordCount: 3,
				mappedCount: 3,
				excludedPastCount: 1,
				upcomingCount: 2,
				today: "2026-03-01",
			},
		});
		expect(
			findLogEntry(
				logger.info.mock.calls,
				"events.attio.list_upcoming_events_succeeded",
			),
		).toBeDefined();
	});

	it("logs and rethrows list query failures", async () => {
		mocks.recordsQuery.mockRejectedValueOnce(new Error("attio query exploded"));
		const logger = {
			debug: vi.fn(),
			info: vi.fn(),
			warn: vi.fn(),
			error: vi.fn(),
		};
		const port = createEventsPortAttio({
			apiKey: "attio-api-key",
			eventsObjectId: "attio-events-object-id",
			clock: testClock,
			logger,
		});

		await expect(
			port.listUpcomingEvents({ userId: asUserId("user-1") }),
		).rejects.toThrow("attio query exploded");
		expect(
			findLogEntry(
				logger.error.mock.calls,
				"events.attio.list_upcoming_events_failed",
			),
		).toMatchObject({
			error: "attio query exploded",
		});
	});

	it("logs RSVP no-op not_found outcomes", async () => {
		mocks.recordsQuery.mockResolvedValue([
			buildRecord({
				recordId: "event-1",
				projectName: "Founder Dinner",
				eventDate: "2026-03-20",
			}),
		]);
		const logger = {
			debug: vi.fn(),
			info: vi.fn(),
			warn: vi.fn(),
			error: vi.fn(),
		};
		const port = createEventsPortAttio({
			apiKey: "attio-api-key",
			eventsObjectId: "attio-events-object-id",
			clock: testClock,
			logger,
		});

		await port.rsvpToEvent({
			userId: asUserId("user-1"),
			eventId: 999_999,
		});

		expect(
			findLogEntry(logger.info.mock.calls, "events.attio.rsvp_noop_started"),
		).toBeDefined();
		expect(
			findLogEntry(logger.info.mock.calls, "events.attio.rsvp_noop_not_found"),
		).toBeDefined();
	});

	it("lists all events sorted and skips records that fail mapping", async () => {
		mocks.recordsQuery.mockResolvedValue([
			buildRecord({
				recordId: "bad-event",
				projectName: "Bad Event",
				eventDate: "2026-03-25",
				eventCity: "Austin",
			}),
			buildRecord({
				recordId: "zeta-event",
				projectName: "Zeta Event",
				eventDate: "2026-03-25",
			}),
			buildRecord({
				recordId: "alpha-event",
				projectName: "Alpha Event",
				eventDate: "2026-03-20",
			}),
			buildRecord({
				recordId: "undated-event",
				projectName: "Undated Event",
			}),
		]);
		mocks.getFirstValue.mockImplementation((record: unknown, attributeSlug) => {
			const recordId = (() => {
				if (typeof record !== "object" || record === null) {
					return;
				}
				const id = Reflect.get(record, "id");
				if (typeof id !== "object" || id === null) {
					return;
				}
				const candidate = Reflect.get(id, "record_id");
				return typeof candidate === "string" ? candidate : undefined;
			})();
			if (recordId === "bad-event" && attributeSlug === "event_city") {
				throw new Error(
					'Invalid API response: attribute "event_city" mismatch',
				);
			}
			if (typeof record !== "object" || record === null) {
				return;
			}
			const values = Reflect.get(record, "values");
			if (typeof values !== "object" || values === null) {
				return;
			}
			const attributeValues = Reflect.get(values, attributeSlug);
			return Array.isArray(attributeValues) ? attributeValues[0] : undefined;
		});
		const logger = {
			debug: vi.fn(),
			info: vi.fn(),
			warn: vi.fn(),
			error: vi.fn(),
		};
		const port = createEventsPortAttio({
			apiKey: "attio-api-key",
			eventsObjectId: "attio-events-object-id",
			clock: testClock,
			logger,
		});

		const events = await port.listAllEvents();

		expect(events.map((event) => event.title)).toEqual([
			"Alpha Event",
			"Zeta Event",
			"Undated Event",
		]);
		expect(events.map((event) => event.id)).toHaveLength(3);
		expect(
			findLogEntry(
				logger.info.mock.calls,
				"events.attio.list_all_events_started",
			),
		).toBeDefined();
		expect(
			findLogEntry(
				logger.info.mock.calls,
				"events.attio.list_all_events_succeeded",
			),
		).toMatchObject({
			details: {
				totalRecords: 4,
				mappedCount: 3,
			},
		});
	});

	it("returns empty list and logs warning for non-array listAllEvents result", async () => {
		mocks.recordsQuery.mockResolvedValue({ data: [] });
		const logger = {
			debug: vi.fn(),
			info: vi.fn(),
			warn: vi.fn(),
			error: vi.fn(),
		};
		const port = createEventsPortAttio({
			apiKey: "attio-api-key",
			eventsObjectId: "attio-events-object-id",
			clock: testClock,
			logger,
		});

		const events = await port.listAllEvents();

		expect(events).toEqual([]);
		expect(
			findLogEntry(
				logger.warn.mock.calls,
				"events.attio.list_all_events_unexpected_result",
			),
		).toMatchObject({
			details: {
				resultType: "object",
			},
		});
	});

	it("logs and rethrows listAllEvents query failures", async () => {
		mocks.recordsQuery.mockRejectedValueOnce(new Error("list all exploded"));
		const logger = {
			debug: vi.fn(),
			info: vi.fn(),
			warn: vi.fn(),
			error: vi.fn(),
		};
		const port = createEventsPortAttio({
			apiKey: "attio-api-key",
			eventsObjectId: "attio-events-object-id",
			clock: testClock,
			logger,
		});

		await expect(port.listAllEvents()).rejects.toThrow("list all exploded");
		expect(
			findLogEntry(
				logger.error.mock.calls,
				"events.attio.list_all_events_failed",
			),
		).toMatchObject({
			error: "list all exploded",
		});
	});
});
