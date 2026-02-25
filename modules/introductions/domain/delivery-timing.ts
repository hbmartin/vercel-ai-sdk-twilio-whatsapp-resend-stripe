import {
	SEND_WINDOW_END_HOUR,
	SEND_WINDOW_START_HOUR,
	SEND_WINDOW_TIMEZONE,
} from "@/modules/introductions/domain/consent-policy";
import { ConfigurationError } from "@/modules/kernel/domain";

export const DELIVERY_WEEKDAYS = [
	"mon",
	"tue",
	"wed",
	"thu",
	"fri",
	"sat",
	"sun",
] as const;

export type DeliveryWeekday = (typeof DELIVERY_WEEKDAYS)[number];

declare const DeliveryTimeZoneBrand: unique symbol;
export type DeliveryTimeZone = string & {
	readonly [DeliveryTimeZoneBrand]: typeof DeliveryTimeZoneBrand;
};

/**
 * Delivery windows must be within a single local day; overnight windows are invalid.
 */
export interface DeliveryWindow {
	readonly weekdays: readonly DeliveryWeekday[];
	readonly startHour: number;
	readonly startMinute: number;
	readonly endHour: number;
	readonly endMinute: number;
}

export interface DeliveryTimingPreference {
	readonly timeZone: DeliveryTimeZone;
	readonly windows: readonly DeliveryWindow[];
}

function isValidTimeZone(value: string): boolean {
	try {
		Intl.DateTimeFormat("en-US", { timeZone: value });
		return true;
	} catch {
		return false;
	}
}

export function createDeliveryTimeZone(value: string): DeliveryTimeZone {
	const trimmed = value.trim();
	if (trimmed.length === 0) {
		throw new ConfigurationError("Delivery timing time zone cannot be empty", {
			timeZone: value,
		});
	}
	if (!isValidTimeZone(trimmed)) {
		throw new ConfigurationError("Invalid delivery timing time zone", {
			timeZone: value,
		});
	}
	return trimmed as DeliveryTimeZone;
}

export function createDeliveryTimingPreference(params: {
	timeZone: string;
	windows: readonly DeliveryWindow[];
}): DeliveryTimingPreference {
	const timeZone = createDeliveryTimeZone(params.timeZone);
	for (const [index, window] of params.windows.entries()) {
		const validationError = getWindowValidationError(window);
		if (validationError) {
			throw new ConfigurationError("Invalid delivery timing window", {
				windowIndex: index,
				reason: validationError,
				window,
			});
		}
	}

	return {
		timeZone,
		windows: params.windows,
	};
}

export const DEFAULT_DELIVERY_TIMING_PREFERENCE: DeliveryTimingPreference =
	createDeliveryTimingPreference({
		timeZone: SEND_WINDOW_TIMEZONE,
		windows: [
			{
				weekdays: DELIVERY_WEEKDAYS,
				startHour: SEND_WINDOW_START_HOUR,
				startMinute: 0,
				endHour: SEND_WINDOW_END_HOUR,
				endMinute: 0,
			},
		],
	});

interface ZonedParts {
	year: number;
	month: number;
	day: number;
	hour: number;
	minute: number;
	weekday: DeliveryWeekday;
}

interface LocalDate {
	year: number;
	month: number;
	day: number;
}

function parseWeekday(weekday: string): DeliveryWeekday {
	switch (weekday) {
		case "Mon":
			return "mon";
		case "Tue":
			return "tue";
		case "Wed":
			return "wed";
		case "Thu":
			return "thu";
		case "Fri":
			return "fri";
		case "Sat":
			return "sat";
		case "Sun":
			return "sun";
		default:
			throw new ConfigurationError(
				"Unrecognized weekday abbreviation in delivery timing",
				{
					weekday,
				},
			);
	}
}

function getZonedParts(date: Date, timeZone: DeliveryTimeZone): ZonedParts {
	const parts = new Intl.DateTimeFormat("en-US", {
		timeZone,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		hourCycle: "h23",
		weekday: "short",
	}).formatToParts(date);

	const getPart = (type: Intl.DateTimeFormatPartTypes): string =>
		parts.find((part) => part.type === type)?.value ?? "0";

	return {
		year: Number.parseInt(getPart("year"), 10),
		month: Number.parseInt(getPart("month"), 10),
		day: Number.parseInt(getPart("day"), 10),
		hour: Number.parseInt(getPart("hour"), 10),
		minute: Number.parseInt(getPart("minute"), 10),
		weekday: parseWeekday(getPart("weekday")),
	};
}

function zonedOffsetMs(date: Date, timeZone: DeliveryTimeZone): number {
	const local = getZonedParts(date, timeZone);
	const localAsUtc = Date.UTC(
		local.year,
		local.month - 1,
		local.day,
		local.hour,
		local.minute,
		0,
		0,
	);
	const dateMinute = new Date(date.getTime());
	dateMinute.setUTCSeconds(0, 0);
	return localAsUtc - dateMinute.valueOf();
}

function toInstantForLocalTime(params: {
	timeZone: DeliveryTimeZone;
	year: number;
	month: number;
	day: number;
	hour: number;
	minute: number;
}): Date {
	const targetUtcGuess = Date.UTC(
		params.year,
		params.month - 1,
		params.day,
		params.hour,
		params.minute,
		0,
		0,
	);

	let candidateMs = targetUtcGuess;
	// Iteratively refine the UTC guess by recomputing zone offset until it stabilizes (max 4 rounds).
	for (let index = 0; index < 4; index += 1) {
		const offset = zonedOffsetMs(new Date(candidateMs), params.timeZone);
		const nextMs = targetUtcGuess - offset;
		if (nextMs === candidateMs) {
			break;
		}
		candidateMs = nextMs;
	}

	const candidate = new Date(candidateMs);
	const local = getZonedParts(candidate, params.timeZone);
	const matchesTarget =
		local.year === params.year &&
		local.month === params.month &&
		local.day === params.day &&
		local.hour === params.hour &&
		local.minute === params.minute;
	if (matchesTarget) {
		return candidate;
	}

	return findNextValidInstant(candidate, params);
}

function findNextValidInstant(
	candidate: Date,
	params: {
		timeZone: DeliveryTimeZone;
		year: number;
		month: number;
		day: number;
		hour: number;
		minute: number;
	},
): Date {
	const searchStartMs = candidate.getTime() - 90 * 60 * 1000;
	const searchEndMs = candidate.getTime() + 3 * 60 * 60 * 1000;
	for (
		let currentMs = searchStartMs;
		currentMs <= searchEndMs;
		currentMs += 60_000
	) {
		const local = getZonedParts(new Date(currentMs), params.timeZone);
		if (
			local.year === params.year &&
			local.month === params.month &&
			local.day === params.day &&
			local.hour === params.hour &&
			local.minute === params.minute
		) {
			return new Date(currentMs);
		}
	}

	for (
		let currentMs = searchStartMs;
		currentMs <= searchEndMs;
		currentMs += 60_000
	) {
		const local = getZonedParts(new Date(currentMs), params.timeZone);
		if (
			local.year !== params.year ||
			local.month !== params.month ||
			local.day !== params.day
		) {
			continue;
		}
		if (
			local.hour > params.hour ||
			(local.hour === params.hour && local.minute >= params.minute)
		) {
			return new Date(currentMs);
		}
	}

	return candidate;
}

function isWindowTimeValid(window: DeliveryWindow): boolean {
	return getWindowValidationError(window) === undefined;
}

function getWindowValidationError(window: DeliveryWindow): string | undefined {
	if (window.weekdays.length === 0) {
		return "weekdays must not be empty";
	}
	if (!isHourInRange(window.startHour)) {
		return "startHour must be an integer between 0 and 23";
	}
	if (!isMinuteInRange(window.startMinute)) {
		return "startMinute must be an integer between 0 and 59";
	}
	if (!isHourInRange(window.endHour)) {
		return "endHour must be an integer between 0 and 23";
	}
	if (!isMinuteInRange(window.endMinute)) {
		return "endMinute must be an integer between 0 and 59";
	}
	const startMinutes = window.startHour * 60 + window.startMinute;
	const endMinutes = window.endHour * 60 + window.endMinute;
	if (endMinutes <= startMinutes) {
		return "end time must be after start time within the same day";
	}
	return undefined;
}

function isHourInRange(value: number): boolean {
	return Number.isInteger(value) && value >= 0 && value <= 23;
}

function isMinuteInRange(value: number): boolean {
	return Number.isInteger(value) && value >= 0 && value <= 59;
}

function isInsideSingleWindow(
	local: ZonedParts,
	window: DeliveryWindow,
): boolean {
	if (!window.weekdays.includes(local.weekday)) {
		return false;
	}
	const minuteOfDay = local.hour * 60 + local.minute;
	const startMinuteOfDay = window.startHour * 60 + window.startMinute;
	const endMinuteOfDay = window.endHour * 60 + window.endMinute;
	return minuteOfDay >= startMinuteOfDay && minuteOfDay < endMinuteOfDay;
}

function addDays(localDate: LocalDate, days: number): LocalDate {
	const shifted = new Date(
		Date.UTC(localDate.year, localDate.month - 1, localDate.day + days),
	);
	return {
		year: shifted.getUTCFullYear(),
		month: shifted.getUTCMonth() + 1,
		day: shifted.getUTCDate(),
	};
}

function startCandidateForDate(params: {
	localDate: LocalDate;
	window: DeliveryWindow;
	timeZone: DeliveryTimeZone;
}): Date {
	return toInstantForLocalTime({
		timeZone: params.timeZone,
		year: params.localDate.year,
		month: params.localDate.month,
		day: params.localDate.day,
		hour: params.window.startHour,
		minute: params.window.startMinute,
	});
}

function isSameLocalDate(local: ZonedParts, date: LocalDate): boolean {
	return (
		local.year === date.year &&
		local.month === date.month &&
		local.day === date.day
	);
}

function isWindowStartLocalTime(
	local: ZonedParts,
	window: DeliveryWindow,
): boolean {
	return local.hour === window.startHour && local.minute === window.startMinute;
}

function findLaterMatchingWindowStart(params: {
	after: Date;
	localDate: LocalDate;
	window: DeliveryWindow;
	timeZone: DeliveryTimeZone;
}): Date | undefined {
	const searchEndMs = params.after.getTime() + 3 * 60 * 60 * 1000;
	for (
		let currentMs = params.after.getTime() + 60_000;
		currentMs <= searchEndMs;
		currentMs += 60_000
	) {
		const local = getZonedParts(new Date(currentMs), params.timeZone);
		if (!isSameLocalDate(local, params.localDate)) {
			continue;
		}
		if (isWindowStartLocalTime(local, params.window)) {
			return new Date(currentMs);
		}
	}
	return undefined;
}

function findWindowStartCandidateAtOrAfter(params: {
	localDate: LocalDate;
	window: DeliveryWindow;
	timeZone: DeliveryTimeZone;
	notBefore: Date;
}): Date | undefined {
	if (!isWindowTimeValid(params.window)) {
		return undefined;
	}
	const candidate = startCandidateForDate({
		localDate: params.localDate,
		window: params.window,
		timeZone: params.timeZone,
	});
	const candidateLocal = getZonedParts(candidate, params.timeZone);
	if (!params.window.weekdays.includes(candidateLocal.weekday)) {
		return undefined;
	}
	const candidateInsideWindow =
		isSameLocalDate(candidateLocal, params.localDate) &&
		isInsideSingleWindow(candidateLocal, params.window);
	if (candidate.getTime() >= params.notBefore.getTime()) {
		return candidateInsideWindow ? candidate : undefined;
	}
	if (!isSameLocalDate(candidateLocal, params.localDate)) {
		return undefined;
	}
	if (!isWindowStartLocalTime(candidateLocal, params.window)) {
		return undefined;
	}

	const laterCandidate = findLaterMatchingWindowStart({
		after: candidate,
		localDate: params.localDate,
		window: params.window,
		timeZone: params.timeZone,
	});
	if (!laterCandidate) {
		return undefined;
	}
	if (laterCandidate.getTime() < params.notBefore.getTime()) {
		return undefined;
	}
	return laterCandidate;
}

function findEarliestWindowCandidateForDate(params: {
	localDate: LocalDate;
	windows: readonly DeliveryWindow[];
	timeZone: DeliveryTimeZone;
	notBefore: Date;
}): Date | undefined {
	let earliestCandidate: Date | undefined;
	for (const window of params.windows) {
		const candidate = findWindowStartCandidateAtOrAfter({
			localDate: params.localDate,
			window,
			timeZone: params.timeZone,
			notBefore: params.notBefore,
		});
		if (!candidate) {
			continue;
		}
		if (
			!earliestCandidate ||
			candidate.getTime() < earliestCandidate.getTime()
		) {
			earliestCandidate = candidate;
		}
	}
	return earliestCandidate;
}

export function isWithinDeliveryWindow(params: {
	at: Date;
	preference: DeliveryTimingPreference;
}): boolean {
	const local = getZonedParts(params.at, params.preference.timeZone);
	for (const window of params.preference.windows) {
		if (!isWindowTimeValid(window)) {
			continue;
		}
		if (isInsideSingleWindow(local, window)) {
			return true;
		}
	}
	return false;
}

export function nextDeliveryWindowStart(params: {
	notBefore: Date;
	preference: DeliveryTimingPreference;
}): Date {
	if (
		isWithinDeliveryWindow({
			at: params.notBefore,
			preference: params.preference,
		})
	) {
		return params.notBefore;
	}
	const localNow = getZonedParts(params.notBefore, params.preference.timeZone);
	const today = {
		year: localNow.year,
		month: localNow.month,
		day: localNow.day,
	};

	for (let dayOffset = 0; dayOffset < 8; dayOffset += 1) {
		const date = addDays(today, dayOffset);
		const nextCandidate = findEarliestWindowCandidateForDate({
			localDate: date,
			windows: params.preference.windows,
			timeZone: params.preference.timeZone,
			notBefore: params.notBefore,
		});
		if (nextCandidate) {
			return nextCandidate;
		}
	}
	return params.notBefore;
}
