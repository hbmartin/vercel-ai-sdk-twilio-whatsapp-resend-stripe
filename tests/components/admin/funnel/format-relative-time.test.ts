import { describe, expect, it } from "vitest";
import { formatRelativeTime } from "@/components/admin/funnel/format-relative-time";

describe("formatRelativeTime", () => {
	const now = new Date("2026-02-24T12:00:00.000Z");

	it("returns 'in the future' for future dates", () => {
		expect(formatRelativeTime(new Date("2026-02-24T12:01:00.000Z"), now)).toBe(
			"in the future",
		);
	});

	it("returns 'just now' for sub-minute differences", () => {
		expect(formatRelativeTime(new Date("2026-02-24T11:59:45.000Z"), now)).toBe(
			"just now",
		);
	});

	it("returns minute-based output for sub-hour differences", () => {
		expect(formatRelativeTime(new Date("2026-02-24T11:55:00.000Z"), now)).toBe(
			"5m ago",
		);
	});

	it("returns hour-based output for sub-day differences", () => {
		expect(formatRelativeTime(new Date("2026-02-24T09:00:00.000Z"), now)).toBe(
			"3h ago",
		);
	});

	it("returns day-based output for day-or-greater differences", () => {
		expect(formatRelativeTime(new Date("2026-02-21T12:00:00.000Z"), now)).toBe(
			"3d ago",
		);
	});
});
