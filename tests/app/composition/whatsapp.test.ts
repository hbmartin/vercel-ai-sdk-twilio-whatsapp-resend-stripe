import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EventsUseCases } from "@/modules/events";
import type { WhatsAppAiResponder } from "@/modules/whatsapp";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => {
	const createWhatsAppAiResponder = vi.fn(() => ({
		generateResponse: vi.fn(async () => "default-response"),
	}));
	const getEventsUseCases = vi.fn(() => ({
		listUpcomingEvents: vi.fn(async () => ({
			platform: "events",
			section: "upcoming",
			description: "Test feed",
			events: [],
		})),
		rsvpToEvent: vi.fn(async () => ({
			outcome: "not_found",
			eventId: 1,
		})),
	}));
	const getIntroductionsUseCases = vi.fn(() => ({
		requestIntroduction: vi.fn(async () => ({
			outcome: "submitted",
			requestId: "request-1",
		})),
	}));
	const createWhatsAppUseCases = vi.fn(() => ({
		receiveAndRespond: vi.fn(),
	}));

	const getConsentWorkflowUseCases = vi.fn(() => ({
		lookupIntroRequestsForUser: vi.fn(),
		checkConsentWorkflowStatus: vi.fn(),
		recordConsentResponse: vi.fn(),
		confirmConnection: vi.fn(),
		recordFeedback: vi.fn(),
		consentButtonInterceptor: vi.fn(),
		processFollowUps: vi.fn(),
	}));

	return {
		adminOverrideCachePolicy: {},
		getConsentWorkflowUseCases,
		getPromptConfig: vi.fn(() => ({})),
		createChatRepository: vi.fn(() => ({})),
		createMessageRepository: vi.fn(() => ({})),
		createWebhookLogRepository: vi.fn(() => ({})),
		createCacheGateway: vi.fn(() => ({
			get: vi.fn(),
			set: vi.fn(),
			delete: vi.fn(),
		})),
		getObservability: vi.fn(() => ({
			createLogger: vi.fn(() => ({
				debug: vi.fn(),
				info: vi.fn(),
				warn: vi.fn(),
				error: vi.fn(),
			})),
		})),
		createWhatsAppMessenger: vi.fn(() => ({
			sendMessageWithRetry: vi.fn(),
			getErrorMetadata: vi.fn(),
		})),
		getMembershipUseCasesIfConfigured: vi.fn(() => null),
		getEventsUseCases,
		getIntroductionsUseCases,
		createWhatsAppAiResponder,
		getExternalUserUseCases: vi.fn(() => ({
			resolveUserByPhone: vi.fn(),
		})),
		createWhatsAppLogger: vi.fn(() => ({
			debug: vi.fn(),
			info: vi.fn(),
			warn: vi.fn(),
			error: vi.fn(),
		})),
		createWhatsAppTransactionRunner: vi.fn(() => ({})),
		getDefaultIdGenerator: vi.fn(() => ({
			generate: () => "generated-id",
		})),
		createMediaMigrationTrigger: vi.fn(() => vi.fn(async () => {})),
		createWhatsAppUseCases,
		db: {},
	};
});

vi.mock("@/modules/admin", () => ({
	adminOverrideCachePolicy: mocks.adminOverrideCachePolicy,
}));

vi.mock("@/modules/ai/infrastructure/edge-config", () => ({
	getPromptConfig: mocks.getPromptConfig,
}));

vi.mock(
	"@/modules/chats/infrastructure/drizzle/chat-repository-drizzle",
	() => ({
		createChatRepository: mocks.createChatRepository,
	}),
);

vi.mock(
	"@/modules/messages/infrastructure/drizzle/message-repository-drizzle",
	() => ({
		createMessageRepository: mocks.createMessageRepository,
	}),
);

vi.mock(
	"@/modules/webhooks/infrastructure/drizzle/webhook-log-repository-drizzle",
	() => ({
		createWebhookLogRepository: mocks.createWebhookLogRepository,
	}),
);

vi.mock("@/modules/kernel/infrastructure/cache", () => ({
	createCacheGateway: mocks.createCacheGateway,
}));

vi.mock("@/modules/kernel/infrastructure/db", () => ({
	db: mocks.db,
}));

vi.mock("@/modules/whatsapp", () => ({
	createWhatsAppUseCases: mocks.createWhatsAppUseCases,
}));

vi.mock("@/modules/whatsapp/infrastructure/ai/whatsapp-ai-responder", () => ({
	createWhatsAppAiResponder: mocks.createWhatsAppAiResponder,
}));

vi.mock("@/modules/whatsapp/infrastructure/twilio/whatsapp-messenger", () => ({
	createWhatsAppMessenger: mocks.createWhatsAppMessenger,
}));

vi.mock(
	"@/modules/whatsapp/infrastructure/drizzle/whatsapp-transaction-runner",
	() => ({
		createWhatsAppTransactionRunner: mocks.createWhatsAppTransactionRunner,
	}),
);

vi.mock("@/modules/whatsapp/infrastructure/whatsapp-logger", () => ({
	createWhatsAppLogger: mocks.createWhatsAppLogger,
}));

vi.mock("@/app/composition/events", () => ({
	getEventsUseCases: mocks.getEventsUseCases,
}));

vi.mock("@/app/composition/introductions", () => ({
	getIntroductionsUseCases: mocks.getIntroductionsUseCases,
}));

vi.mock("@/app/composition/memberships", () => ({
	getMembershipUseCasesIfConfigured: mocks.getMembershipUseCasesIfConfigured,
}));

vi.mock("@/app/composition/consent-workflows", () => ({
	getConsentWorkflowUseCases: mocks.getConsentWorkflowUseCases,
}));

vi.mock("@/app/composition/external-users", () => ({
	getExternalUserUseCases: mocks.getExternalUserUseCases,
}));

vi.mock("@/app/composition/id-generator", () => ({
	getDefaultIdGenerator: mocks.getDefaultIdGenerator,
}));

vi.mock("@/app/composition/observability", () => ({
	getObservability: mocks.getObservability,
}));

vi.mock(
	"@/app/composition/workflows/migrate-media-urls/media-migration",
	() => ({
		createMediaMigrationTrigger: mocks.createMediaMigrationTrigger,
	}),
);

describe("app/composition/whatsapp", () => {
	beforeEach(() => {
		vi.resetModules();
		vi.clearAllMocks();
	});

	it("does not initialize events use cases when aiResponder override is provided", async () => {
		const { getWhatsAppUseCases } = await import("@/app/composition/whatsapp");
		const aiResponder: WhatsAppAiResponder = {
			generateResponse: async () => "override-response",
		};

		getWhatsAppUseCases({
			aiResponder,
		});

		expect(mocks.getEventsUseCases).not.toHaveBeenCalled();
		expect(mocks.getIntroductionsUseCases).not.toHaveBeenCalled();
		expect(mocks.createWhatsAppAiResponder).not.toHaveBeenCalled();
		expect(mocks.createWhatsAppUseCases).toHaveBeenCalledWith(
			expect.objectContaining({
				aiResponder,
			}),
		);
	});

	it("uses events use case overrides when constructing the default aiResponder", async () => {
		const { getWhatsAppUseCases } = await import("@/app/composition/whatsapp");
		const listUpcomingEvents: EventsUseCases["listUpcomingEvents"] =
			async () => ({
				platform: "events",
				section: "upcoming",
				description: "Override feed",
				events: [],
			});
		const rsvpToEvent: EventsUseCases["rsvpToEvent"] = async () => ({
			outcome: "not_found",
			eventId: 1,
		});

		getWhatsAppUseCases({
			eventsUseCases: {
				listUpcomingEvents,
				rsvpToEvent,
			},
		});

		expect(mocks.getEventsUseCases).not.toHaveBeenCalled();
		expect(mocks.createWhatsAppAiResponder).toHaveBeenCalledWith(
			expect.objectContaining({
				listUpcomingEvents,
				rsvpToEvent,
			}),
		);
	});

	it("initializes events use cases only when building the default aiResponder", async () => {
		const { getWhatsAppUseCases } = await import("@/app/composition/whatsapp");

		getWhatsAppUseCases({
			clock: {
				now: () => new Date("2026-01-01T00:00:00.000Z"),
			},
		});

		expect(mocks.getEventsUseCases).toHaveBeenCalledTimes(1);
		expect(mocks.getIntroductionsUseCases).toHaveBeenCalledTimes(1);
		const eventsUseCases = mocks.getEventsUseCases.mock.results[0]?.value;
		const introductionsUseCases =
			mocks.getIntroductionsUseCases.mock.results[0]?.value;

		expect(mocks.createWhatsAppAiResponder).toHaveBeenCalledWith(
			expect.objectContaining({
				listUpcomingEvents: eventsUseCases.listUpcomingEvents,
				rsvpToEvent: eventsUseCases.rsvpToEvent,
				requestIntroduction: introductionsUseCases.requestIntroduction,
			}),
		);
	});

	it("uses consent tool overrides when constructing the default aiResponder", async () => {
		const { getWhatsAppUseCases } = await import("@/app/composition/whatsapp");
		const respondToConsentRequest = vi.fn(async () => ({
			outcome: "accepted" as const,
		}));
		const confirmConnection = vi.fn(async () => ({
			outcome: "confirmed" as const,
		}));
		const submitIntroFeedback = vi.fn(async () => ({
			outcome: "recorded" as const,
		}));

		getWhatsAppUseCases({
			respondToConsentRequest,
			confirmConnection,
			submitIntroFeedback,
		});

		expect(mocks.createWhatsAppAiResponder).toHaveBeenCalledWith(
			expect.objectContaining({
				respondToConsentRequest,
				confirmConnection,
				submitIntroFeedback,
			}),
		);
	});
});
