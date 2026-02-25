import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	createDebuggerEventRepositoryStub,
	createWebhookLogRepositoryStub,
} from "@/tests/support/whatsapp-test-doubles";

vi.mock(
	"@/modules/whatsapp/infrastructure/drizzle/debugger-event-repository-drizzle",
	() => ({
		createDebuggerEventRepository: vi.fn(() =>
			createDebuggerEventRepositoryStub(),
		),
	}),
);

vi.mock(
	"@/modules/webhooks/infrastructure/drizzle/webhook-log-repository-drizzle",
	() => ({
		createWebhookLogRepository: vi.fn(() => createWebhookLogRepositoryStub()),
	}),
);

describe("twilio-alerts-use-cases", () => {
	beforeEach(() => {
		vi.resetModules();
	});

	it("createTwilioAlertsUseCases returns both use cases", async () => {
		const { createTwilioAlertsUseCases } = await import(
			"@/modules/whatsapp/factory"
		);

		const useCases = createTwilioAlertsUseCases({
			debuggerEventRepository: createDebuggerEventRepositoryStub(),
			webhookLogRepository: createWebhookLogRepositoryStub(),
			clock: { now: () => new Date("2024-03-01T00:00:00Z") },
		});

		expect(useCases.listDebuggerEvents).toBeTypeOf("function");
		expect(useCases.getDeliveryStatusSummary).toBeTypeOf("function");
	});

	it("createTwilioAlertsUseCases uses provided overrides", async () => {
		const { createTwilioAlertsUseCases } = await import(
			"@/modules/whatsapp/factory"
		);

		const mockDebuggerRepo = createDebuggerEventRepositoryStub();
		const mockWebhookRepo = createWebhookLogRepositoryStub();

		const useCases = createTwilioAlertsUseCases({
			debuggerEventRepository: mockDebuggerRepo,
			webhookLogRepository: mockWebhookRepo,
			clock: { now: () => new Date("2024-03-01T00:00:00Z") },
		});

		const result = await useCases.listDebuggerEvents({ limit: 10 });
		expect(result.events).toEqual([]);
		expect(mockDebuggerRepo.listRecent).toHaveBeenCalledWith({ limit: 10 });

		const summary = await useCases.getDeliveryStatusSummary();
		expect(summary.sent).toBe(0);
		expect(mockWebhookRepo.countByDeliveryStatus).toHaveBeenCalled();
	});
});
