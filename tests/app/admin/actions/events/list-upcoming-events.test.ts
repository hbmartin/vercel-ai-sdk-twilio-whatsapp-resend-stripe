import { beforeEach, describe, expect, it, vi } from "vitest";

const mockListUpcomingEvents = vi.fn();
const mockWithAdminAction = vi.fn();

vi.mock("@/app/composition/events", () => ({
	getEventsUseCases: () => ({
		listUpcomingEvents: mockListUpcomingEvents,
		rsvpToEvent: vi.fn(),
	}),
}));

vi.mock("@/app/admin/actions/auth-utils", () => ({
	withAdminAction: (
		options: { permissionKey: string; fallbackError: string },
		action: () => Promise<unknown>,
	) => mockWithAdminAction(options, action),
}));

describe("listUpcomingEventsAction", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockWithAdminAction.mockImplementation(async (_options, action) => {
			const result = await action();
			return { success: true, ...result };
		});
	});

	it("returns feed from events use case", async () => {
		const feed = {
			platform: "Sovereign Community",
			section: "Experiences",
			description: "Curated events",
			events: [],
		};
		mockListUpcomingEvents.mockResolvedValue(feed);

		const { listUpcomingEventsAction } = await import(
			"@/app/admin/actions/events/list-upcoming-events-action"
		);
		const result = await listUpcomingEventsAction({ userId: "user-1" });

		expect(result).toEqual({ success: true, feed });
		expect(mockListUpcomingEvents).toHaveBeenCalledWith({ userId: "user-1" });
	});

	it("uses EVENTS_READ permission", async () => {
		mockListUpcomingEvents.mockResolvedValue({
			platform: "Sovereign Community",
			section: "Experiences",
			description: "Curated events",
			events: [],
		});

		const { listUpcomingEventsAction } = await import(
			"@/app/admin/actions/events/list-upcoming-events-action"
		);
		await listUpcomingEventsAction({ userId: "user-1" });

		expect(mockWithAdminAction).toHaveBeenCalledWith(
			expect.objectContaining({
				permissionKey: "admin:events:read",
				fallbackError: "Failed to load events",
			}),
			expect.any(Function),
		);
	});
});
