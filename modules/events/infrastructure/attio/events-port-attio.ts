import {
	type AttioRecordLike,
	type AttioSdk,
	createAttioSdk,
	extractRecordId,
	getFirstValue,
	type RecordObjectId,
} from "attio-ts-sdk";
import { format } from "date-fns";
import { z } from "zod";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import type {
	EventsPort,
	ListUpcomingEventsParams,
	RsvpToEventParams,
} from "../../application/ports/events-port";
import {
	asEventExternalRef,
	asEventExternalSource,
	type Event,
	type EventStatus,
	type EventVenue,
	type RsvpToEventResult,
	type UpcomingEventsFeed,
	upcomingEventsFeedSchema,
} from "../../domain";

const DEFAULT_QUERY_LIMIT = 100;
const EVENTS_PLATFORM = "Sovereign Community";
const EVENTS_SECTION = "Experiences";
const EVENTS_DESCRIPTION =
	"Upcoming events synced from Attio records for sovereign community operations.";
const ATTIO_EXTERNAL_SOURCE = asEventExternalSource("attio");
const MAX_EVENT_ID = 2_147_483_647;
const TWENTY_FOUR_HOUR_TIME_REGEX = /^(\d{1,2}):(\d{2})$/;
const MERIDIEM_TIME_REGEX = /^(\d{1,2}):(\d{2})\s*([AaPp][Mm])$/;

const attioObjectIdSchema = z.custom<RecordObjectId>(
	(value) => typeof value === "string" && value.trim().length > 0,
	{ message: "Attio events object ID must be a non-empty string" },
);

const textValueSchema = z
	.object({
		value: z.string().min(1),
	})
	.passthrough();
const numberValueSchema = z
	.object({
		value: z.number(),
	})
	.passthrough();
const dateValueSchema = z
	.object({
		value: z.iso.date(),
	})
	.passthrough();
const optionTitleValueSchema = z
	.object({
		option: z
			.object({
				title: z.string().min(1),
			})
			.passthrough(),
	})
	.passthrough();

type EventDraftSchedule =
	| {
			schedule: "scheduled";
			date: string;
			datetime: string;
	  }
	| {
			schedule: "unscheduled";
			date: undefined;
			datetime: undefined;
	  };

interface EventDraftBase {
	externalSource: Event["externalSource"];
	externalRef: Event["externalRef"];
	title: Event["title"];
	time: Event["time"];
	venue: EventVenue;
	guests: Event["guests"];
	status: EventStatus;
	stage?: string;
	eventType?: string;
}

type EventDraft = EventDraftBase & EventDraftSchedule;

export interface CreateEventsPortAttioDependencies {
	apiKey: string;
	eventsObjectId: string;
	clock: Clock;
	logger?: Logger;
	sdk?: AttioSdk;
}

interface Runtime {
	objectId: RecordObjectId;
	clock: Clock;
	logger: Logger;
	sdk: AttioSdk;
}

interface UpcomingFilterResult {
	events: EventDraft[];
	today: string;
	excludedPastCount: number;
}

interface DeterministicEventIdAssignmentResult {
	events: Event[];
	collisionCount: number;
}

interface MappedEventsResult {
	events: Event[];
	mappedCount: number;
}

function toRecordObjectId(objectId: string): RecordObjectId {
	return attioObjectIdSchema.parse(objectId);
}

function readTextValue(
	record: AttioRecordLike,
	attributeSlug: string,
): string | undefined {
	const value = getFirstValue(record, attributeSlug, {
		schema: textValueSchema,
	});
	return value?.value;
}

function readNumberValue(
	record: AttioRecordLike,
	attributeSlug: string,
): number | undefined {
	const value = getFirstValue(record, attributeSlug, {
		schema: numberValueSchema,
	});
	return value?.value;
}

function readDateValue(
	record: AttioRecordLike,
	attributeSlug: string,
): string | undefined {
	const value = getFirstValue(record, attributeSlug, {
		schema: dateValueSchema,
	});
	return value?.value;
}

function readOptionTitle(
	record: AttioRecordLike,
	attributeSlug: string,
): string | undefined {
	const value = getFirstValue(record, attributeSlug, {
		schema: optionTitleValueSchema,
	});
	return value?.option?.title;
}

function formatTime(hours: number, minutes: number): string {
	return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function parseTwentyFourHourMatch(raw: string): string | undefined {
	const match = TWENTY_FOUR_HOUR_TIME_REGEX.exec(raw);
	if (!match) {
		return;
	}

	const hoursRaw = match[1];
	const minutesRaw = match[2];
	if (!(hoursRaw && minutesRaw)) {
		return;
	}

	const hours = Number(hoursRaw);
	const minutes = Number(minutesRaw);
	if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
		return;
	}

	return formatTime(hours, minutes);
}

function parseMeridiemMatch(raw: string): string | undefined {
	const match = MERIDIEM_TIME_REGEX.exec(raw);
	if (!match) {
		return;
	}

	const hourRaw = match[1];
	const minuteRaw = match[2];
	const markerRaw = match[3];
	if (!(hourRaw && minuteRaw && markerRaw)) {
		return;
	}

	const hourValue = Number(hourRaw);
	const minuteValue = Number(minuteRaw);
	if (hourValue < 1 || hourValue > 12 || minuteValue < 0 || minuteValue > 59) {
		return;
	}

	const marker = markerRaw.toUpperCase();
	const hours24 =
		marker === "AM"
			? hourValue === 12
				? 0
				: hourValue
			: hourValue === 12
				? 12
				: hourValue + 12;

	return formatTime(hours24, minuteValue);
}

function toTwentyFourHourTime(raw: string): string | undefined {
	const normalized = raw.trim();
	return parseTwentyFourHourMatch(normalized) ?? parseMeridiemMatch(normalized);
}

function resolveDateAndDateTime(params: {
	date: string | undefined;
	normalizedTime: string | undefined;
}): EventDraftSchedule {
	if (!params.date) {
		return { schedule: "unscheduled", date: undefined, datetime: undefined };
	}

	const datetime = params.normalizedTime
		? `${params.date}T${params.normalizedTime}:00`
		: `${params.date}T00:00:00`;

	return { schedule: "scheduled", date: params.date, datetime };
}

function resolveGuests(guestsRaw: number | undefined): number | undefined {
	if (guestsRaw === undefined || !Number.isFinite(guestsRaw)) {
		return undefined;
	}

	return Math.max(0, Math.floor(guestsRaw));
}

function resolveEventStatus(params: {
	capacityTotal: number | undefined;
	currentRsvpCount: number | undefined;
}): EventStatus {
	if (
		params.capacityTotal !== undefined &&
		params.currentRsvpCount !== undefined &&
		params.currentRsvpCount >= params.capacityTotal
	) {
		return "sold_out";
	}

	return "rsvp_available";
}

function mapRecordToEventDraft(
	record: AttioRecordLike,
): EventDraft | undefined {
	const externalRefRaw = extractRecordId(record);
	const title = readTextValue(record, "project_name");
	const date = readDateValue(record, "event_date");
	if (!(externalRefRaw && title)) {
		return;
	}

	const timeRaw = readTextValue(record, "event_start_time");
	const normalizedTime = timeRaw ? toTwentyFourHourTime(timeRaw) : undefined;
	const resolvedTime = normalizedTime ?? "TBD";

	const venueName = readTextValue(record, "venue_name") ?? "TBD venue";
	const venueCity = readOptionTitle(record, "event_city") ?? "TBD city";
	const venue: EventVenue = {
		name: venueName,
		city: venueCity,
		state: "N/A",
	};

	const guestsRaw = readNumberValue(record, "capacity_total");
	const guests = resolveGuests(guestsRaw);
	const currentRsvpCount = readNumberValue(record, "current_rsvp_count");
	const stage = readOptionTitle(record, "stage");
	const eventType = readOptionTitle(record, "event_type");

	const resolvedDate = resolveDateAndDateTime({
		date,
		normalizedTime,
	});

	return {
		externalSource: ATTIO_EXTERNAL_SOURCE,
		externalRef: asEventExternalRef(externalRefRaw),
		title,
		time: resolvedTime,
		...resolvedDate,
		venue,
		guests,
		status: resolveEventStatus({
			capacityTotal: guestsRaw,
			currentRsvpCount,
		}),
		stage,
		eventType,
	};
}

interface MapRecordWithSkipsResult {
	mapped: EventDraft | undefined;
	failed: boolean;
}

function mapRecordWithSkips(params: {
	runtime: Runtime;
	record: AttioRecordLike;
	recordIndex: number;
	userId: ListUpcomingEventsParams["userId"];
}): MapRecordWithSkipsResult {
	try {
		return {
			mapped: mapRecordToEventDraft(params.record),
			failed: false,
		};
	} catch (error) {
		params.runtime.logger.warn({
			event: "events.attio.list_upcoming_events_record_mapping_failed",
			error: error instanceof Error ? error.message : String(error),
			details: {
				objectId: params.runtime.objectId,
				recordId: extractRecordId(params.record),
				recordIndex: params.recordIndex,
				userId: params.userId,
			},
		});
		return { mapped: undefined, failed: true };
	}
}

export function hashExternalRefToEventId(externalRef: string): number {
	let hash = 0;
	for (let index = 0; index < externalRef.length; index += 1) {
		// eslint-disable-next-line unicorn/prefer-code-point -- intentional: hashes UTF-16 code units for deterministic consistency; switching requires loop refactor
		hash = (hash * 31 + externalRef.charCodeAt(index)) % (MAX_EVENT_ID - 1);
	}

	return hash + 1;
}

export function assignDeterministicEventIds(
	eventDrafts: EventDraft[],
	createCandidateId: (externalRef: string) => number = hashExternalRefToEventId,
): Event[] {
	return assignDeterministicEventIdsWithMetrics(eventDrafts, createCandidateId)
		.events;
}

function assignDeterministicEventIdsWithMetrics(
	eventDrafts: EventDraft[],
	createCandidateId: (externalRef: string) => number = hashExternalRefToEventId,
): DeterministicEventIdAssignmentResult {
	let collisionCount = 0;
	const usedIds = new Set<number>();
	const events = eventDrafts.map((draft) => {
		let eventId = createCandidateId(draft.externalRef);
		while (usedIds.has(eventId)) {
			collisionCount += 1;
			eventId = eventId >= MAX_EVENT_ID ? 1 : eventId + 1;
		}
		usedIds.add(eventId);
		return {
			id: eventId,
			...draft,
		};
	});

	return {
		events,
		collisionCount,
	};
}

function compareEventDrafts(a: EventDraft, b: EventDraft): number {
	if (a.schedule !== b.schedule) {
		return a.schedule === "unscheduled" ? 1 : -1;
	}
	if (a.schedule === "scheduled" && b.schedule === "scheduled") {
		const dateComparison = a.date.localeCompare(b.date);
		if (dateComparison !== 0) {
			return dateComparison;
		}
	}

	const titleComparison = a.title.localeCompare(b.title);
	if (titleComparison !== 0) {
		return titleComparison;
	}

	return a.externalRef.localeCompare(b.externalRef);
}

function filterUpcomingEvents(params: {
	events: EventDraft[];
	clock: Clock;
}): UpcomingFilterResult {
	const today = format(params.clock.now(), "yyyy-MM-dd");
	// Add Attio stage-based exclusion here (e.g. hide "development") once stage taxonomy is finalized.
	const events = params.events.filter(
		(event) => event.schedule === "unscheduled" || event.date >= today,
	);
	return {
		events,
		today,
		excludedPastCount: params.events.length - events.length,
	};
}

function buildEmptyFeed(): UpcomingEventsFeed {
	return upcomingEventsFeedSchema.parse({
		platform: EVENTS_PLATFORM,
		section: EVENTS_SECTION,
		description: EVENTS_DESCRIPTION,
		events: [],
	});
}

function logListUpcomingEventsStarted(params: {
	runtime: Runtime;
	userId: ListUpcomingEventsParams["userId"];
}): void {
	params.runtime.logger.info({
		event: "events.attio.list_upcoming_events_started",
		details: {
			objectId: params.runtime.objectId,
			queryLimit: DEFAULT_QUERY_LIMIT,
			userId: params.userId,
		},
	});
}

async function queryAttioRecords(params: {
	runtime: Runtime;
	userId: ListUpcomingEventsParams["userId"];
}): Promise<unknown> {
	try {
		return await params.runtime.sdk.records.query({
			object: params.runtime.objectId,
			paginate: true,
			limit: DEFAULT_QUERY_LIMIT,
		});
	} catch (error) {
		params.runtime.logger.error({
			event: "events.attio.list_upcoming_events_failed",
			error: error instanceof Error ? error.message : String(error),
			exception: error instanceof Error ? error : undefined,
			details: {
				objectId: params.runtime.objectId,
				queryLimit: DEFAULT_QUERY_LIMIT,
				userId: params.userId,
			},
		});
		throw error;
	}
}

function parseRecordQueryResult(params: {
	runtime: Runtime;
	queryResult: unknown;
	userId: ListUpcomingEventsParams["userId"];
}): AttioRecordLike[] | undefined {
	if (!Array.isArray(params.queryResult)) {
		params.runtime.logger.warn({
			event: "events.attio.list_upcoming_events_unexpected_result",
			details: {
				resultType: typeof params.queryResult,
				objectId: params.runtime.objectId,
				userId: params.userId,
			},
		});
		return;
	}

	params.runtime.logger.info({
		event: "events.attio.list_upcoming_events_query_completed",
		details: {
			objectId: params.runtime.objectId,
			recordCount: params.queryResult.length,
			userId: params.userId,
		},
	});
	return params.queryResult;
}

function mapRecordQueryResultToEvents(params: {
	runtime: Runtime;
	records: AttioRecordLike[];
	userId: ListUpcomingEventsParams["userId"];
}): MappedEventsResult {
	let mappingFailureCount = 0;
	const mappedEventDrafts: EventDraft[] = [];
	params.records.forEach((record, recordIndex) => {
		const result = mapRecordWithSkips({
			runtime: params.runtime,
			record,
			recordIndex,
			userId: params.userId,
		});
		if (result.failed) {
			mappingFailureCount += 1;
		}
		if (result.mapped) {
			mappedEventDrafts.push(result.mapped);
		}
	});
	const skippedDuringMappingCount =
		params.records.length - mappedEventDrafts.length;
	const upcomingFilterResult = filterUpcomingEvents({
		events: mappedEventDrafts,
		clock: params.runtime.clock,
	});
	const upcomingEventDrafts =
		upcomingFilterResult.events.sort(compareEventDrafts);
	const idAssignment =
		assignDeterministicEventIdsWithMetrics(upcomingEventDrafts);

	if (skippedDuringMappingCount > 0) {
		params.runtime.logger.warn({
			event: "events.attio.list_upcoming_events_records_skipped",
			details: {
				objectId: params.runtime.objectId,
				recordCount: params.records.length,
				skippedDuringMappingCount,
				mappingFailureCount,
				userId: params.userId,
			},
		});
	}

	params.runtime.logger.info({
		event: "events.attio.list_upcoming_events_mapped",
		details: {
			objectId: params.runtime.objectId,
			recordCount: params.records.length,
			mappedCount: mappedEventDrafts.length,
			excludedPastCount: upcomingFilterResult.excludedPastCount,
			upcomingCount: upcomingEventDrafts.length,
			today: upcomingFilterResult.today,
			idCollisionCount: idAssignment.collisionCount,
			mappingFailureCount,
			userId: params.userId,
		},
	});

	return {
		events: idAssignment.events,
		mappedCount: mappedEventDrafts.length,
	};
}

async function loadUpcomingEvents(
	runtime: Runtime,
	params: ListUpcomingEventsParams,
): Promise<UpcomingEventsFeed> {
	logListUpcomingEventsStarted({ runtime, userId: params.userId });
	const queryResult = await queryAttioRecords({
		runtime,
		userId: params.userId,
	});
	const records = parseRecordQueryResult({
		runtime,
		queryResult,
		userId: params.userId,
	});
	if (!records) {
		return buildEmptyFeed();
	}

	const mappedResult = mapRecordQueryResultToEvents({
		runtime,
		records,
		userId: params.userId,
	});

	runtime.logger.info({
		event: "events.attio.list_upcoming_events_succeeded",
		details: {
			objectId: runtime.objectId,
			recordCount: records.length,
			mappedCount: mappedResult.mappedCount,
			upcomingCount: mappedResult.events.length,
			userId: params.userId,
		},
	});

	return upcomingEventsFeedSchema.parse({
		platform: EVENTS_PLATFORM,
		section: EVENTS_SECTION,
		description: EVENTS_DESCRIPTION,
		events: mappedResult.events,
	});
}

async function loadAllEvents(runtime: Runtime): Promise<Event[]> {
	runtime.logger.info({
		event: "events.attio.list_all_events_started",
		details: { objectId: runtime.objectId },
	});

	let queryResult: unknown;
	try {
		queryResult = await runtime.sdk.records.query({
			object: runtime.objectId,
			paginate: true,
			limit: DEFAULT_QUERY_LIMIT,
		});
	} catch (error) {
		runtime.logger.error({
			event: "events.attio.list_all_events_failed",
			error: error instanceof Error ? error.message : String(error),
			exception: error instanceof Error ? error : undefined,
			details: { objectId: runtime.objectId },
		});
		throw error;
	}

	if (!Array.isArray(queryResult)) {
		runtime.logger.warn({
			event: "events.attio.list_all_events_unexpected_result",
			details: {
				resultType: typeof queryResult,
				objectId: runtime.objectId,
			},
		});
		return [];
	}

	const eventDrafts: EventDraft[] = [];
	for (const record of queryResult) {
		try {
			const draft = mapRecordToEventDraft(record as AttioRecordLike);
			if (draft) {
				eventDrafts.push(draft);
			}
		} catch {
			// skip unmappable records
		}
	}

	const sorted = eventDrafts.sort(compareEventDrafts);
	const events = assignDeterministicEventIds(sorted);

	runtime.logger.info({
		event: "events.attio.list_all_events_succeeded",
		details: {
			objectId: runtime.objectId,
			totalRecords: queryResult.length,
			mappedCount: events.length,
		},
	});

	return events;
}

async function rsvpNoOp(params: {
	runtime: Runtime;
	eventId: number;
	userId: RsvpToEventParams["userId"];
}): Promise<RsvpToEventResult> {
	params.runtime.logger.info({
		event: "events.attio.rsvp_noop_started",
		details: {
			eventId: params.eventId,
			userId: params.userId,
		},
	});
	const feed = await loadUpcomingEvents(params.runtime, {
		userId: params.userId,
	});
	const matched = feed.events.find((event) => event.id === params.eventId);
	if (!matched) {
		params.runtime.logger.info({
			event: "events.attio.rsvp_noop_not_found",
			details: {
				eventId: params.eventId,
				userId: params.userId,
			},
		});
		return { outcome: "not_found", eventId: params.eventId };
	}
	params.runtime.logger.info({
		event: "events.attio.rsvp_noop_succeeded",
		details: {
			eventId: matched.id,
			userId: params.userId,
		},
	});
	return {
		outcome: "success",
		event: matched,
	};
}

export function createEventsPortAttio(
	dependencies: CreateEventsPortAttioDependencies,
): EventsPort {
	const runtime: Runtime = {
		objectId: toRecordObjectId(dependencies.eventsObjectId),
		clock: dependencies.clock,
		logger: dependencies.logger ?? createLogger("events.attio-port"),
		sdk:
			dependencies.sdk ??
			createAttioSdk({
				config: {
					apiKey: dependencies.apiKey,
					throwOnError: true,
				},
			}),
	};

	return {
		listUpcomingEvents: (params) => loadUpcomingEvents(runtime, params),
		rsvpToEvent: (params) =>
			rsvpNoOp({
				runtime,
				eventId: params.eventId,
				userId: params.userId,
			}),
		listAllEvents: () => loadAllEvents(runtime),
	};
}
