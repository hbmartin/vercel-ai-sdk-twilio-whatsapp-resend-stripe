import { describe, expect, it } from "vitest";
import {
	createDeliveryTimeZone,
	createDeliveryTimingPreference,
	DEFAULT_DELIVERY_TIMING_PREFERENCE,
	isWithinDeliveryWindow,
	nextDeliveryWindowStart,
} from "@/modules/introductions/domain/delivery-timing";

describe("delivery timing model", () => {
	it("treats default policy as inside window at 10am Los Angeles across DST seasons", () => {
		const winter = new Date("2026-02-22T18:00:00Z");
		const summer = new Date("2026-07-01T17:00:00Z");
		expect(
			isWithinDeliveryWindow({
				at: winter,
				preference: DEFAULT_DELIVERY_TIMING_PREFERENCE,
			}),
		).toBe(true);
		expect(
			isWithinDeliveryWindow({
				at: summer,
				preference: DEFAULT_DELIVERY_TIMING_PREFERENCE,
			}),
		).toBe(true);
	});

	it("rejects invalid time zones when creating preferences", () => {
		expect(() => createDeliveryTimeZone("Not/ARealTimeZone")).toThrow(
			"Invalid delivery timing time zone",
		);
		expect(() => createDeliveryTimeZone("")).toThrow(
			"Delivery timing time zone cannot be empty",
		);
		expect(() => createDeliveryTimeZone("  ")).toThrow(
			"Delivery timing time zone cannot be empty",
		);
	});

	it("rejects invalid windows when creating preferences", () => {
		expect(() =>
			createDeliveryTimingPreference({
				timeZone: "America/Los_Angeles",
				windows: [
					{
						weekdays: [],
						startHour: 9,
						startMinute: 0,
						endHour: 10,
						endMinute: 0,
					},
				],
			}),
		).toThrow("Invalid delivery timing window");
		expect(() =>
			createDeliveryTimingPreference({
				timeZone: "America/Los_Angeles",
				windows: [
					{
						weekdays: ["mon"],
						startHour: 10,
						startMinute: 0,
						endHour: 10,
						endMinute: 0,
					},
				],
			}),
		).toThrow("Invalid delivery timing window");
	});

	it("moves nonexistent spring-forward local start to the next valid local minute", () => {
		const preference = createDeliveryTimingPreference({
			timeZone: "America/Los_Angeles",
			windows: [
				{
					weekdays: ["sun"],
					startHour: 2,
					startMinute: 30,
					endHour: 4,
					endMinute: 0,
				},
			],
		});

		const result = nextDeliveryWindowStart({
			notBefore: new Date("2026-03-08T09:50:00Z"),
			preference,
		});

		expect(result.toISOString()).toBe("2026-03-08T10:00:00.000Z");
	});

	it("returns the earliest post-gap minute for Europe/London spring-forward", () => {
		const preference = createDeliveryTimingPreference({
			timeZone: "Europe/London",
			windows: [
				{
					weekdays: ["sun"],
					startHour: 1,
					startMinute: 30,
					endHour: 3,
					endMinute: 0,
				},
			],
		});

		const result = nextDeliveryWindowStart({
			notBefore: new Date("2026-03-29T00:45:00Z"),
			preference,
		});

		expect(result.toISOString()).toBe("2026-03-29T01:00:00.000Z");
	});

	it("uses deterministic earlier instant for ambiguous fall-back local start", () => {
		const preference = createDeliveryTimingPreference({
			timeZone: "America/Los_Angeles",
			windows: [
				{
					weekdays: ["sun"],
					startHour: 1,
					startMinute: 30,
					endHour: 3,
					endMinute: 0,
				},
			],
		});

		const result = nextDeliveryWindowStart({
			notBefore: new Date("2026-11-01T08:00:00Z"),
			preference,
		});

		expect(result.toISOString()).toBe("2026-11-01T08:30:00.000Z");
	});

	it("uses second ambiguous fall-back local start when first one is before notBefore", () => {
		const preference = createDeliveryTimingPreference({
			timeZone: "America/Los_Angeles",
			windows: [
				{
					weekdays: ["sun"],
					startHour: 1,
					startMinute: 30,
					endHour: 3,
					endMinute: 0,
				},
			],
		});

		const result = nextDeliveryWindowStart({
			notBefore: new Date("2026-11-01T09:15:00Z"),
			preference,
		});

		expect(result.toISOString()).toBe("2026-11-01T09:30:00.000Z");
	});

	it("skips DST-shifted start times that land outside the configured window", () => {
		const preference = createDeliveryTimingPreference({
			timeZone: "America/Los_Angeles",
			windows: [
				{
					weekdays: ["sun"],
					startHour: 2,
					startMinute: 30,
					endHour: 2,
					endMinute: 45,
				},
			],
		});

		const result = nextDeliveryWindowStart({
			notBefore: new Date("2026-03-08T09:50:00Z"),
			preference,
		});

		expect(result.toISOString()).toBe("2026-03-15T09:30:00.000Z");
	});

	it("detects midnight windows correctly at 00:30 local time", () => {
		const preference = createDeliveryTimingPreference({
			timeZone: "America/Los_Angeles",
			windows: [
				{
					weekdays: ["sun"],
					startHour: 0,
					startMinute: 0,
					endHour: 1,
					endMinute: 0,
				},
			],
		});
		expect(
			isWithinDeliveryWindow({
				at: new Date("2026-02-22T08:30:00Z"),
				preference,
			}),
		).toBe(true);
	});

	it("supports multi-window schedules for architecture evolution", () => {
		const preference = createDeliveryTimingPreference({
			timeZone: "America/Los_Angeles",
			windows: [
				{
					weekdays: ["mon", "tue", "wed", "thu", "fri"],
					startHour: 9,
					startMinute: 0,
					endHour: 12,
					endMinute: 0,
				},
				{
					weekdays: ["mon", "tue", "wed", "thu", "fri"],
					startHour: 13,
					startMinute: 0,
					endHour: 17,
					endMinute: 0,
				},
			],
		});

		const noonBreak = new Date("2026-02-23T20:30:00Z");
		expect(isWithinDeliveryWindow({ at: noonBreak, preference })).toBe(false);

		const nextWindow = nextDeliveryWindowStart({
			notBefore: noonBreak,
			preference,
		});
		expect(nextWindow.toISOString()).toBe("2026-02-23T21:00:00.000Z");
	});
});
