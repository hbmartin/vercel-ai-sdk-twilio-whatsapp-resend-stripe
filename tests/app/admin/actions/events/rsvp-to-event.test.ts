import { beforeEach, describe, expect, it, vi } from "vitest";
import { asEventExternalRef, asEventExternalSource } from "@/modules/events";

const mockRsvpToEvent = vi.fn();
const mockWithAdminAction = vi.fn();

vi.mock("@/app/composition/events", () => ({
	getEventsUseCases: () => ({
		listUpcomingEvents: vi.fn(),
		rsvpToEvent: mockRsvpToEvent,
	}),
}));

vi.mock("@/app/admin/actions/auth-utils", () => ({
	withAdminAction: (
		options: { permissionKey: string; fallbackError: string },
		action: () => Promise<unknown>,
	) => mockWithAdminAction(options, action),
}));

describe("rsvpToEventAction", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockWithAdminAction.mockImplementation(async (_options, action) => {
			const result = await action();
			return { success: true, ...result };
		});
	});

	it("returns RSVP result from use case", async () => {
		mockRsvpToEvent.mockResolvedValue({
			outcome: "success",
			event: {
				id: 1,
				externalSource: asEventExternalSource("attio"),
				externalRef: asEventExternalRef("attio-event-1"),
				title: "Founder Dinner",
				schedule: "scheduled" as const,
				date: "2026-01-01",
				time: "19:00",
				datetime: "2026-01-01T19:00:00",
				venue: { name: "Venue", city: "Austin", state: "TX" },
				guests: 20,
				status: "already_rsvped",
			},
		});

		const { rsvpToEventAction } = await import(
			"@/app/admin/actions/events/rsvp-to-event-action"
		);
		const result = await rsvpToEventAction({ userId: "user-1", eventId: 1 });

		expect(result.success).toBe(true);
		expect(mockRsvpToEvent).toHaveBeenCalledWith({
			userId: "user-1",
			eventId: 1,
		});
	});

	it("uses EVENTS_WRITE permission", async () => {
		mockRsvpToEvent.mockResolvedValue({ outcome: "not_found", eventId: 999 });
		const { rsvpToEventAction } = await import(
			"@/app/admin/actions/events/rsvp-to-event-action"
		);

		await rsvpToEventAction({ userId: "user-1", eventId: 999 });

		expect(mockWithAdminAction).toHaveBeenCalledWith(
			expect.objectContaining({
				permissionKey: "admin:events:write",
				fallbackError: "Failed to RSVP to event",
			}),
			expect.any(Function),
		);
	});

	it("returns validation error for invalid params", async () => {
		const { rsvpToEventAction } = await import(
			"@/app/admin/actions/events/rsvp-to-event-action"
		);

		const result = await rsvpToEventAction({ userId: "", eventId: 0 });

		expect(result).toEqual({
			success: false,
			error: "Invalid RSVP params",
			code: "bad_request:validation",
		});
		expect(mockWithAdminAction).not.toHaveBeenCalled();
	});
});
