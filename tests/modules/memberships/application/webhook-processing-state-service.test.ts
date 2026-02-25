import { describe, expect, it, vi } from "vitest";
import type { Logger } from "@/modules/kernel/observability";
import type { StripeEventRepository } from "@/modules/memberships/application/ports/stripe-event-repository";
import { createWebhookProcessingStateService } from "@/modules/memberships/application/services/webhook/webhook-processing-state-service";

const createLogger = (): Logger => ({
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn(),
	debug: vi.fn(),
	child: vi.fn().mockReturnThis(),
});

const createRepository = (): StripeEventRepository =>
	({
		markProcessingIfNotProcessed: vi
			.fn()
			.mockResolvedValue({ outcome: "created" }),
		markProcessed: vi.fn().mockResolvedValue(undefined),
		markError: vi.fn().mockResolvedValue(undefined),
		getByStripeEventId: vi.fn(),
	}) as unknown as StripeEventRepository;

describe("webhook processing state service", () => {
	it("returns ack_ok for duplicates", async () => {
		const repo = createRepository();
		vi.mocked(repo.markProcessingIfNotProcessed).mockResolvedValue({
			outcome: "duplicate",
			status: "processed",
		});
		const service = createWebhookProcessingStateService({
			stripeEventRepository: repo,
			logger: createLogger(),
		});

		const result = await service.markProcessingIfNotProcessed({
			eventId: "evt_1",
			eventType: "checkout.session.completed",
			payload: { sessionId: "cs_1" },
		});

		expect(result).toEqual({
			outcome: "ack_ok",
			reason: "duplicate",
			status: "processed",
		});
	});

	it("returns ack_retry when reservation fails", async () => {
		const repo = createRepository();
		vi.mocked(repo.markProcessingIfNotProcessed).mockResolvedValue({
			outcome: "error",
			error: new Error("db unavailable"),
		});
		const service = createWebhookProcessingStateService({
			stripeEventRepository: repo,
			logger: createLogger(),
		});

		const result = await service.markProcessingIfNotProcessed({
			eventId: "evt_2",
			eventType: "checkout.session.completed",
			payload: { sessionId: "cs_2" },
		});

		expect(result).toEqual({
			outcome: "ack_retry",
			reason: "reservation_failed",
			errorMessage: "db unavailable",
		});
	});

	it("marks retry reservations as reserved with retrying flag", async () => {
		const repo = createRepository();
		vi.mocked(repo.markProcessingIfNotProcessed).mockResolvedValue({
			outcome: "retry",
		});
		const service = createWebhookProcessingStateService({
			stripeEventRepository: repo,
			logger: createLogger(),
		});

		const result = await service.markProcessingIfNotProcessed({
			eventId: "evt_retry",
			eventType: "invoice.paid",
			payload: { invoiceId: "in_123" },
		});

		expect(result).toEqual({
			outcome: "reserved",
			retrying: true,
			reservation: {
				transition: "reserved",
				stripeEventId: "evt_retry",
				eventId: "evt_retry",
				eventType: "invoice.paid",
			},
		});
	});

	it("delegates markProcessed and markError transitions", async () => {
		const repo = createRepository();
		const service = createWebhookProcessingStateService({
			stripeEventRepository: repo,
			logger: createLogger(),
		});
		const reservation = {
			transition: "reserved" as const,
			stripeEventId: "evt_3" as const,
			eventId: "evt_3",
			eventType: "customer.subscription.updated",
		};

		await service.markProcessed({ reservation });
		await service.markError({
			reservation,
			errorMessage: "transient error",
		});

		expect(repo.markProcessed).toHaveBeenCalledWith("evt_3");
		expect(repo.markError).toHaveBeenCalledWith("evt_3", "transient error");
	});
});
