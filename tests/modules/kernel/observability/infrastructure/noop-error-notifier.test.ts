import { describe, expect, it } from "vitest";
import { createNoopErrorNotifier } from "@/modules/kernel/observability/infrastructure/noop-error-notifier";

describe("createNoopErrorNotifier", () => {
	it("does nothing when notify is called", () => {
		const notifier = createNoopErrorNotifier();

		expect(() => {
			notifier.notify({ service: "test", fields: { event: "test.error" } });
		}).not.toThrow();
	});
});
