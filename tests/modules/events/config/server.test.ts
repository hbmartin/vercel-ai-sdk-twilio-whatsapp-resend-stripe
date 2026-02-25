import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("modules/events/config/server", () => {
	const originalApiKey = process.env.ATTIO_API_KEY;
	const originalEventsObjectId = process.env.ATTIO_EVENTS_OBJECT_ID;

	beforeEach(() => {
		vi.resetModules();
		vi.unstubAllEnvs();
		delete process.env.ATTIO_API_KEY;
		delete process.env.ATTIO_EVENTS_OBJECT_ID;
	});

	afterEach(() => {
		vi.unstubAllEnvs();
		if (originalApiKey === undefined) {
			delete process.env.ATTIO_API_KEY;
		} else {
			process.env.ATTIO_API_KEY = originalApiKey;
		}

		if (originalEventsObjectId === undefined) {
			delete process.env.ATTIO_EVENTS_OBJECT_ID;
			return;
		}
		process.env.ATTIO_EVENTS_OBJECT_ID = originalEventsObjectId;
	});

	it("returns config when ATTIO_API_KEY and ATTIO_EVENTS_OBJECT_ID are set", async () => {
		vi.stubEnv("ATTIO_API_KEY", "attio-api-key");
		vi.stubEnv("ATTIO_EVENTS_OBJECT_ID", "events-object-id");

		const { getAttioEventsConfig } = await import(
			"@/modules/events/config/server"
		);

		expect(getAttioEventsConfig()).toEqual({
			apiKey: "attio-api-key",
			eventsObjectId: "events-object-id",
		});
	});

	it("returns null when ATTIO_API_KEY is missing", async () => {
		vi.stubEnv("ATTIO_EVENTS_OBJECT_ID", "events-object-id");

		const { getAttioEventsConfig } = await import(
			"@/modules/events/config/server"
		);

		expect(getAttioEventsConfig()).toBeNull();
	});

	it("returns null when ATTIO_EVENTS_OBJECT_ID is missing", async () => {
		vi.stubEnv("ATTIO_API_KEY", "attio-api-key");

		const { getAttioEventsConfig } = await import(
			"@/modules/events/config/server"
		);

		expect(getAttioEventsConfig()).toBeNull();
	});

	it("returns null when values are blank", async () => {
		vi.stubEnv("ATTIO_API_KEY", "   ");
		vi.stubEnv("ATTIO_EVENTS_OBJECT_ID", "   ");

		const { getAttioEventsConfig } = await import(
			"@/modules/events/config/server"
		);

		expect(getAttioEventsConfig()).toBeNull();
	});
});
