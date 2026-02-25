import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	type GetEventDetailActionResult,
	getEventDetailAction,
} from "@/app/admin/actions/events";
import {
	EventsPage,
	isUpcomingOrUndated,
	toLocalDateString,
} from "@/components/admin/events/events-page";
import type { AdminEventSummary } from "@/modules/events";
import { asEventExternalRef, asEventExternalSource } from "@/modules/events";

vi.mock("@/app/admin/actions/events", () => ({
	getEventDetailAction: vi.fn(),
}));

function createSummary(overrides?: {
	id?: number;
	externalRef?: string;
	title?: string;
	date?: string;
	rsvpCount?: number;
	stage?: string;
	eventType?: string;
	guests?: number;
}): AdminEventSummary {
	return {
		event: {
			id: overrides?.id ?? 1,
			externalSource: asEventExternalSource("attio"),
			externalRef: asEventExternalRef(overrides?.externalRef ?? "event-1"),
			title: overrides?.title ?? "Test Event",
			schedule: "scheduled",
			date: overrides?.date ?? "2099-12-01",
			time: "19:00",
			datetime: "2099-12-01T19:00:00",
			venue: { name: "Venue", city: "Austin", state: "TX" },
			guests: overrides?.guests,
			status: "rsvp_available",
			stage: overrides?.stage,
			eventType: overrides?.eventType,
		},
		rsvpCount: overrides?.rsvpCount ?? 0,
	};
}

function createDeferred<T>() {
	let resolve!: (value: T) => void;
	let reject!: (error: unknown) => void;
	const promise = new Promise<T>((promiseResolve, promiseReject) => {
		resolve = promiseResolve;
		reject = promiseReject;
	});
	return { promise, resolve, reject };
}

describe("EventsPage", () => {
	const mockedGetEventDetailAction = vi.mocked(getEventDetailAction);

	beforeEach(() => {
		mockedGetEventDetailAction.mockReset();
	});

	it("renders events table with correct columns", () => {
		const events = [
			createSummary({ title: "Dinner Party", rsvpCount: 3, guests: 20 }),
		];
		render(<EventsPage events={events} />);

		expect(screen.getByText("Dinner Party")).toBeTruthy();
		const rsvpBadge = screen.getByText("3");
		expect(rsvpBadge).toBeTruthy();
		expect(rsvpBadge.className).toContain("bg-secondary");
		expect(screen.getByText("Austin")).toBeTruthy();
		expect(screen.getByText("20")).toBeTruthy();
	});

	it("shows dash for missing or zero capacity", () => {
		render(
			<EventsPage
				events={[
					createSummary({
						id: 1,
						externalRef: "missing-capacity",
						guests: undefined,
						stage: "Planning",
						eventType: "Dinner",
					}),
					createSummary({
						id: 2,
						externalRef: "zero-capacity",
						title: "Zero Capacity",
						guests: 0,
						stage: "Planning",
						eventType: "Dinner",
					}),
				]}
			/>,
		);

		expect(screen.getAllByText("-")).toHaveLength(2);
	});

	it("shows empty state when no upcoming events", () => {
		const pastEvent = createSummary({ date: "2020-01-01" });
		render(<EventsPage events={[pastEvent]} />);

		expect(screen.getByText("No upcoming events.")).toBeTruthy();
	});

	it("shows stage badge when stage is present", () => {
		const events = [createSummary({ stage: "Planning" })];
		render(<EventsPage events={events} />);

		expect(screen.getByText("Planning")).toBeTruthy();
	});

	it("shows event type when present", () => {
		const events = [createSummary({ eventType: "Dinner" })];
		render(<EventsPage events={events} />);

		expect(screen.getByText("Dinner")).toBeTruthy();
	});

	it("renders past-events switch", () => {
		render(<EventsPage events={[]} />);

		expect(screen.getByRole("switch", { name: "Past events" })).toBeTruthy();
	});

	it("toggles between upcoming and past event views", () => {
		render(
			<EventsPage
				events={[
					createSummary({
						id: 1,
						externalRef: "upcoming-event",
						title: "Upcoming Event",
						date: "2099-01-01",
					}),
					createSummary({
						id: 2,
						externalRef: "past-event",
						title: "Past Event",
						date: "2020-01-01",
					}),
				]}
			/>,
		);

		expect(screen.getByText("Upcoming Event")).toBeTruthy();
		expect(screen.queryByText("Past Event")).toBeNull();

		fireEvent.click(screen.getByRole("switch", { name: "Past events" }));
		expect(screen.getByText("Past Event")).toBeTruthy();
		expect(screen.queryByText("Upcoming Event")).toBeNull();

		fireEvent.click(screen.getByRole("switch", { name: "Past events" }));
		expect(screen.getByText("Upcoming Event")).toBeTruthy();
		expect(screen.queryByText("Past Event")).toBeNull();
	});

	it("formats local calendar date without UTC conversion", () => {
		const toIsoStringSpy = vi
			.spyOn(Date.prototype, "toISOString")
			.mockImplementation(() => {
				throw new Error("unexpected UTC conversion");
			});

		expect(toLocalDateString(new Date(2026, 1, 14, 23, 59, 59))).toBe(
			"2026-02-14",
		);

		toIsoStringSpy.mockRestore();
	});

	it("classifies event dates relative to provided local day string", () => {
		expect(
			isUpcomingOrUndated({ dateStr: undefined, today: "2026-02-14" }),
		).toBe(true);
		expect(isUpcomingOrUndated({ dateStr: "", today: "2026-02-14" })).toBe(
			true,
		);
		expect(
			isUpcomingOrUndated({ dateStr: "2026-02-14", today: "2026-02-14" }),
		).toBe(true);
		expect(
			isUpcomingOrUndated({ dateStr: "2026-02-15", today: "2026-02-14" }),
		).toBe(true);
		expect(
			isUpcomingOrUndated({ dateStr: "2026-02-13", today: "2026-02-14" }),
		).toBe(false);
	});

	it("ignores stale rejected detail requests after switching events", async () => {
		const firstRequest = createDeferred<GetEventDetailActionResult>();
		const secondRequest = createDeferred<GetEventDetailActionResult>();

		mockedGetEventDetailAction
			.mockImplementationOnce(() => firstRequest.promise)
			.mockImplementationOnce(() => secondRequest.promise);

		render(
			<EventsPage
				events={[
					createSummary({
						id: 1,
						externalRef: "event-1",
						title: "First Event",
					}),
					createSummary({
						id: 2,
						externalRef: "event-2",
						title: "Second Event",
					}),
				]}
			/>,
		);

		fireEvent.click(screen.getByText("First Event"));
		expect(screen.getByText("Loading details...")).toBeTruthy();
		expect(
			screen.getByText("Loading details...").closest(".rounded-lg.border"),
		).toBeTruthy();

		fireEvent.click(screen.getByText("Second Event"));
		expect(mockedGetEventDetailAction).toHaveBeenCalledTimes(2);

		firstRequest.reject(new Error("network error"));

		await waitFor(() => {
			expect(screen.getByText("Loading details...")).toBeTruthy();
			expect(screen.queryByText("Failed to load event detail")).toBeNull();
		});

		secondRequest.resolve({
			success: true,
			detail: {
				rsvps: [],
				views: [],
			},
		});

		await waitFor(() => {
			expect(screen.getByText("RSVPs (0)")).toBeTruthy();
			expect(screen.queryByText("Failed to load event detail")).toBeNull();
			expect(
				screen.getByText("RSVPs (0)").closest(".rounded-lg.border"),
			).toBeTruthy();
		});
	});

	it("loads event detail once and reuses it after collapse", async () => {
		mockedGetEventDetailAction.mockResolvedValue({
			success: true,
			detail: {
				rsvps: [],
				views: [],
			},
		});

		render(
			<EventsPage
				events={[
					createSummary({
						id: 1,
						externalRef: "event-1",
						title: "Reusable Detail Event",
					}),
				]}
			/>,
		);

		fireEvent.click(screen.getByText("Reusable Detail Event"));

		await waitFor(() => {
			expect(screen.getByText("RSVPs (0)")).toBeTruthy();
		});
		expect(mockedGetEventDetailAction).toHaveBeenCalledTimes(1);

		fireEvent.click(screen.getByText("Reusable Detail Event"));
		expect(screen.queryByText("RSVPs (0)")).toBeNull();

		fireEvent.click(screen.getByText("Reusable Detail Event"));
		expect(screen.getByText("RSVPs (0)")).toBeTruthy();
		expect(screen.queryByText("Loading details...")).toBeNull();
		expect(mockedGetEventDetailAction).toHaveBeenCalledTimes(1);
	});

	it("prefetches detail on hover and deduplicates in-flight requests", async () => {
		const request = createDeferred<GetEventDetailActionResult>();
		mockedGetEventDetailAction.mockImplementation(() => request.promise);

		render(
			<EventsPage
				events={[
					createSummary({
						id: 1,
						externalRef: "event-1",
						title: "Hover Detail Event",
					}),
				]}
			/>,
		);

		const row = screen.getByText("Hover Detail Event").closest("tr");
		expect(row).toBeTruthy();
		if (!row) {
			throw new Error("expected event row");
		}

		fireEvent.mouseEnter(row);
		fireEvent.click(screen.getByText("Hover Detail Event"));
		fireEvent.mouseEnter(row);

		expect(mockedGetEventDetailAction).toHaveBeenCalledTimes(1);
		expect(screen.getByText("Loading details...")).toBeTruthy();

		request.resolve({
			success: true,
			detail: {
				rsvps: [],
				views: [],
			},
		});

		await waitFor(() => {
			expect(screen.getByText("RSVPs (0)")).toBeTruthy();
		});
		expect(mockedGetEventDetailAction).toHaveBeenCalledTimes(1);
	});
});
