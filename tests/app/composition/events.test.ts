import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => {
	const createEventsUseCases = vi.fn(() => ({
		listUpcomingEvents: vi.fn(),
		rsvpToEvent: vi.fn(),
	}));
	const createEventsPortAttio = vi.fn(() => ({
		listUpcomingEvents: vi.fn(),
		rsvpToEvent: vi.fn(),
	}));
	const createEventsPortUnconfigured = vi.fn(() => ({
		listUpcomingEvents: vi.fn(),
		rsvpToEvent: vi.fn(),
	}));
	const getAttioEventsConfig = vi.fn(() => null);
	const createCacheGateway = vi.fn(() => ({
		get: vi.fn(),
		set: vi.fn(),
		delete: vi.fn(),
	}));
	const getDefaultClock = vi.fn(() => ({
		now: () => new Date("2026-03-01T00:00:00.000Z"),
	}));
	const createLogger = vi.fn(() => ({
		debug: vi.fn(),
		info: vi.fn(),
		warn: vi.fn(),
		error: vi.fn(),
	}));
	const getObservability = vi.fn(() => ({
		createLogger,
	}));

	return {
		createEventsUseCases,
		createEventsPortAttio,
		createEventsPortUnconfigured,
		getAttioEventsConfig,
		createCacheGateway,
		getDefaultClock,
		createLogger,
		getObservability,
	};
});

vi.mock("@/modules/events", () => ({
	createEventsUseCases: mocks.createEventsUseCases,
}));

vi.mock("@/modules/events/config", () => ({
	getAttioEventsConfig: mocks.getAttioEventsConfig,
}));

vi.mock("@/modules/events/infrastructure/attio/events-port-attio", () => ({
	createEventsPortAttio: mocks.createEventsPortAttio,
}));

vi.mock(
	"@/modules/events/infrastructure/unconfigured/events-port-unconfigured",
	() => ({
		createEventsPortUnconfigured: mocks.createEventsPortUnconfigured,
	}),
);

vi.mock("@/modules/kernel/infrastructure/cache", () => ({
	createCacheGateway: mocks.createCacheGateway,
}));

vi.mock("@/app/composition/clock", () => ({
	getDefaultClock: mocks.getDefaultClock,
}));

vi.mock("@/app/composition/observability", () => ({
	getObservability: mocks.getObservability,
}));

describe("app/composition/events", () => {
	beforeEach(() => {
		vi.resetModules();
		vi.clearAllMocks();
		mocks.getAttioEventsConfig.mockReturnValue(null);
	});

	it("uses Attio events adapter when Attio config exists", async () => {
		mocks.getAttioEventsConfig.mockReturnValue({
			apiKey: "attio-api-key",
			eventsObjectId: "events-object-id",
		});

		const { getEventsUseCases } = await import("@/app/composition/events");
		getEventsUseCases();

		expect(mocks.createEventsPortAttio).toHaveBeenCalledWith(
			expect.objectContaining({
				apiKey: "attio-api-key",
				eventsObjectId: "events-object-id",
				clock: expect.objectContaining({
					now: expect.any(Function),
				}),
				logger: expect.objectContaining({
					debug: expect.any(Function),
					info: expect.any(Function),
					warn: expect.any(Function),
					error: expect.any(Function),
				}),
			}),
		);
		expect(mocks.createEventsPortUnconfigured).not.toHaveBeenCalled();
		expect(mocks.createEventsUseCases).toHaveBeenCalledWith(
			expect.objectContaining({
				eventsPort: mocks.createEventsPortAttio.mock.results[0]?.value,
			}),
		);
	});

	it("uses unconfigured adapter when Attio config is missing", async () => {
		mocks.getAttioEventsConfig.mockReturnValue(null);

		const { getEventsUseCases } = await import("@/app/composition/events");
		getEventsUseCases();

		expect(mocks.createEventsPortUnconfigured).toHaveBeenCalledTimes(1);
		expect(mocks.createEventsPortAttio).not.toHaveBeenCalled();
		expect(mocks.createEventsUseCases).toHaveBeenCalledWith(
			expect.objectContaining({
				eventsPort: mocks.createEventsPortUnconfigured.mock.results[0]?.value,
			}),
		);
	});

	it("prefers explicit eventsPort override over adapter resolution", async () => {
		mocks.getAttioEventsConfig.mockReturnValue({
			apiKey: "attio-api-key",
			eventsObjectId: "events-object-id",
		});
		const overrideEventsPort = {
			listUpcomingEvents: vi.fn(),
			rsvpToEvent: vi.fn(),
		};

		const { getEventsUseCases } = await import("@/app/composition/events");
		getEventsUseCases({
			eventsPort: overrideEventsPort,
		});

		expect(mocks.createEventsPortAttio).not.toHaveBeenCalled();
		expect(mocks.createEventsPortUnconfigured).not.toHaveBeenCalled();
		expect(mocks.createEventsUseCases).toHaveBeenCalledWith(
			expect.objectContaining({
				eventsPort: overrideEventsPort,
			}),
		);
	});
});
