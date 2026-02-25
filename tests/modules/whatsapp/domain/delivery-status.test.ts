import { describe, expect, it } from "vitest";
import {
	DELIVERY_STATUS_ORDER,
	type DeliveryStatus,
	parseDeliveryStatus,
	shouldTransition,
	TERMINAL_FAILURE_STATUSES,
} from "@/modules/whatsapp/domain/delivery-status";

describe("delivery status state machine", () => {
	it("allows any status when current is undefined", () => {
		for (const incoming of [
			...DELIVERY_STATUS_ORDER,
			...TERMINAL_FAILURE_STATUSES,
		] as DeliveryStatus[]) {
			expect(shouldTransition(undefined, incoming)).toBe(true);
		}
	});

	it("prevents overwriting terminal failure statuses", () => {
		for (const current of TERMINAL_FAILURE_STATUSES) {
			for (const incoming of [
				...DELIVERY_STATUS_ORDER,
				...TERMINAL_FAILURE_STATUSES,
			] as DeliveryStatus[]) {
				expect(shouldTransition(current, incoming)).toBe(false);
			}
		}
	});

	it("allows terminal failures to override pre-delivery statuses", () => {
		for (const incoming of TERMINAL_FAILURE_STATUSES) {
			expect(shouldTransition("queued", incoming)).toBe(true);
			expect(shouldTransition("accepted", incoming)).toBe(true);
			expect(shouldTransition("sending", incoming)).toBe(true);
			expect(shouldTransition("sent", incoming)).toBe(true);
		}
	});

	it("prevents terminal failures from overwriting terminal success statuses", () => {
		for (const incoming of TERMINAL_FAILURE_STATUSES) {
			expect(shouldTransition("delivered", incoming)).toBe(false);
			expect(shouldTransition("read", incoming)).toBe(false);
		}
	});

	it("allows forward progress and same status", () => {
		expect(shouldTransition("queued", "queued")).toBe(true);
		expect(shouldTransition("queued", "accepted")).toBe(true);
		expect(shouldTransition("accepted", "sending")).toBe(true);
		expect(shouldTransition("sending", "sent")).toBe(true);
		expect(shouldTransition("sent", "delivered")).toBe(true);
		expect(shouldTransition("delivered", "read")).toBe(true);
	});

	it("blocks regression in progress statuses", () => {
		expect(shouldTransition("sent", "accepted")).toBe(false);
		expect(shouldTransition("delivered", "sending")).toBe(false);
		expect(shouldTransition("read", "sent")).toBe(false);
	});

	it("returns false when current status is unknown", () => {
		expect(shouldTransition("unknown_status" as DeliveryStatus, "sent")).toBe(
			false,
		);
	});

	it("returns false when incoming status is unknown non-terminal", () => {
		expect(shouldTransition("sent", "unknown_status" as DeliveryStatus)).toBe(
			false,
		);
	});

	it("allows same terminal failure status transition from undefined", () => {
		for (const status of TERMINAL_FAILURE_STATUSES) {
			expect(shouldTransition(undefined, status)).toBe(true);
		}
	});

	it("allows every progress status to itself", () => {
		for (const status of DELIVERY_STATUS_ORDER) {
			expect(shouldTransition(status, status)).toBe(true);
		}
	});

	it("returns false when both current and incoming are unknown non-terminal", () => {
		expect(
			shouldTransition(
				"unknown_a" as DeliveryStatus,
				"unknown_b" as DeliveryStatus,
			),
		).toBe(false);
	});

	it("returns false when incoming is unknown but current is valid progress", () => {
		expect(shouldTransition("queued", "unknown_xyz" as DeliveryStatus)).toBe(
			false,
		);
	});
});

describe("parseDeliveryStatus", () => {
	it("parses valid progress status", () => {
		expect(parseDeliveryStatus("queued")).toBe("queued");
		expect(parseDeliveryStatus("sent")).toBe("sent");
		expect(parseDeliveryStatus("delivered")).toBe("delivered");
		expect(parseDeliveryStatus("read")).toBe("read");
	});

	it("parses valid terminal failure status", () => {
		expect(parseDeliveryStatus("failed")).toBe("failed");
		expect(parseDeliveryStatus("undelivered")).toBe("undelivered");
		expect(parseDeliveryStatus("canceled")).toBe("canceled");
	});

	it("returns undefined for invalid status", () => {
		expect(parseDeliveryStatus("unknown")).toBeUndefined();
		expect(parseDeliveryStatus("scheduled")).toBeUndefined();
		expect(parseDeliveryStatus("")).toBeUndefined();
	});
});
