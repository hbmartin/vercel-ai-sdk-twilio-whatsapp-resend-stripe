import { describe, expect, it, vi } from "vitest";
import { asEventExternalRef, asEventExternalSource } from "@/modules/events";
import type { EventRsvpRepository } from "@/modules/events/application/ports/event-rsvp-repository";
import type { EventViewLogRepository } from "@/modules/events/application/ports/event-view-log-repository";
import { createGetAdminEventDetail } from "@/modules/events/application/use-cases/get-admin-event-detail";
import { asUserId } from "@/modules/kernel/domain";

const eventExternalSource = asEventExternalSource("attio");
const eventExternalRef = asEventExternalRef("event-1");

describe("createGetAdminEventDetail", () => {
	it("returns rsvps and views for an event", async () => {
		const rsvps = [
			{
				id: "rsvp-1",
				userId: asUserId("user-1"),
				userName: "Alice",
				eventExternalSource,
				eventExternalRef,
				rsvpedAt: new Date("2026-01-15"),
			},
		];
		const views = [
			{
				id: "view-1",
				userId: asUserId("user-2"),
				userName: "Bob",
				eventExternalSource,
				eventExternalRef,
				viewedAt: new Date("2026-01-14"),
			},
		];

		const eventRsvpRepository: EventRsvpRepository = {
			recordRsvp: vi.fn(),
			countByEvent: vi.fn(),
			listByEvent: vi.fn().mockResolvedValue(rsvps),
		};

		const eventViewLogRepository: EventViewLogRepository = {
			logViews: vi.fn(),
			listByEvent: vi.fn().mockResolvedValue(views),
		};

		const getAdminEventDetail = createGetAdminEventDetail({
			eventRsvpRepository,
			eventViewLogRepository,
		});

		const result = await getAdminEventDetail({
			eventExternalSource,
			eventExternalRef,
		});

		expect(result.rsvps).toEqual(rsvps);
		expect(result.views).toEqual(views);
		expect(eventRsvpRepository.listByEvent).toHaveBeenCalledWith({
			eventExternalSource,
			eventExternalRef,
		});
		expect(eventViewLogRepository.listByEvent).toHaveBeenCalledWith({
			eventExternalSource,
			eventExternalRef,
		});
	});

	it("returns empty arrays when no data exists", async () => {
		const eventRsvpRepository: EventRsvpRepository = {
			recordRsvp: vi.fn(),
			countByEvent: vi.fn(),
			listByEvent: vi.fn().mockResolvedValue([]),
		};

		const eventViewLogRepository: EventViewLogRepository = {
			logViews: vi.fn(),
			listByEvent: vi.fn().mockResolvedValue([]),
		};

		const getAdminEventDetail = createGetAdminEventDetail({
			eventRsvpRepository,
			eventViewLogRepository,
		});

		const result = await getAdminEventDetail({
			eventExternalSource,
			eventExternalRef,
		});

		expect(result.rsvps).toEqual([]);
		expect(result.views).toEqual([]);
	});
});
