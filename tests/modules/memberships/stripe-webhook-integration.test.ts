import type Stripe from "stripe";
import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import type { Logger } from "@/modules/kernel/observability";
import type { StripeGateway } from "@/modules/memberships/application/ports/stripe-gateway";
import { createStripeEventRepository } from "@/modules/memberships/testing";
import { createStripeWebhookHandler } from "@/modules/memberships/transport/http/stripe-webhook-handler";
import {
	createPgliteTestDatabase,
	type PgliteTestDatabase,
} from "@/tests/support/pglite-test-db";

const createMockLogger = (): Logger => ({
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn(),
	debug: vi.fn(),
	child: vi.fn().mockReturnThis(),
});

function createStripeEventFixture(params: {
	eventId: string;
	eventType: string;
	data: Record<string, unknown>;
}): Stripe.Event {
	return {
		id: params.eventId,
		object: "event",
		api_version: "2026-02-25.clover" as any, // Using the correct version per configuration
		created: 1_763_413_200,
		data: {
			object: params.data as Stripe.Event.Data.Object,
		},
		livemode: false,
		pending_webhooks: 1,
		request: {
			id: null,
			idempotency_key: null,
		},
		type: params.eventType as Stripe.Event.Type,
	};
}

const createMockStripeGateway = (): StripeGateway =>
	({
		verifyWebhookSignature: vi.fn((rawBody: string | Buffer) => {
			// Deterministic mock based on body content for testing
			const bodyString = rawBody.toString();
			if (bodyString.includes("duplicate_payload")) {
				return {
					event: createStripeEventFixture({
						eventId: "evt_duplicate_test_123",
						eventType: "checkout.session.completed",
						data: { id: "cs_dup_test_123", mode: "subscription" },
					}),
				};
			}
			return {
				event: createStripeEventFixture({
					eventId: "evt_single_test_123",
					eventType: "checkout.session.completed",
					data: { id: "cs_single_test_123", mode: "subscription" },
				}),
			};
		}),
		createCheckoutSession: vi.fn(),
		getCheckoutSession: vi.fn(),
		getSubscription: vi.fn(),
		getInvoice: vi.fn(),
		expireCheckoutSession: vi.fn(),
	}) as unknown as StripeGateway;

const createMockUseCases = () => ({
	processCheckoutCompleted: vi.fn().mockResolvedValue({ success: true }),
	expireCheckoutSessionInvite: vi
		.fn()
		.mockResolvedValue({ outcome: "expired" }),
	syncSubscriptionStatus: vi.fn().mockResolvedValue(undefined),
	validateInvite: vi.fn(),
	createCheckoutSession: vi.fn(),
	getWelcomePageData: vi.fn(),
	createInvite: vi.fn(),
	listInvites: vi.fn(),
	revokeInvite: vi.fn(),
	listSubscriptions: vi.fn(),
});

describe("Stripe Webhook Integration (with PGLite)", () => {
	let testDb: PgliteTestDatabase;
	let mockLogger: Logger;
	let mockStripeGateway: StripeGateway;
	let mockUseCases: ReturnType<typeof createMockUseCases>;

	beforeAll(async () => {
		testDb = await createPgliteTestDatabase();
	});

	beforeEach(async () => {
		await testDb.truncate();
	});

	afterAll(async () => {
		await testDb.close();
	});

	it("processes a webhook event and then correctly identifies a duplicate", async () => {
		// Setup dependencies
		mockLogger = createMockLogger();
		mockStripeGateway = createMockStripeGateway();
		mockUseCases = createMockUseCases();

		// Use REAL Drizzle repository connected to PGLite
		const realRepo = createStripeEventRepository({
			db: testDb.db,
			logger: mockLogger,
		});

		const handler = createStripeWebhookHandler({
			stripeGateway: mockStripeGateway,
			stripeEventRepository: realRepo,
			useCases: mockUseCases,
			logger: mockLogger,
		});

		const params = {
			rawBody: "duplicate_payload", // Triggers the deterministic mock event ID
			signature: "valid_signature",
			runInBackground: (fn: () => Promise<unknown>) => fn(), // Run immediately
			defer: (fn: () => void) => fn(), // Run immediately
		};

		// --- First Call ---
		const response1 = await handler(params);

		expect(response1.status).toBe(200);

		// Assert repository interaction (implicit via DB state)
		const eventInDb = await realRepo.getByStripeEventId(
			"evt_duplicate_test_123" as any,
		);
		expect(eventInDb).not.toBeNull();
		expect(eventInDb?.status).toBe("processed"); // Should be processed after success

		// Assert use case was called
		expect(mockUseCases.processCheckoutCompleted).toHaveBeenCalledTimes(1);
		expect(mockUseCases.processCheckoutCompleted).toHaveBeenCalledWith({
			sessionId: "cs_dup_test_123",
		});

		// Clear mocks to verify second call behavior
		mockUseCases.processCheckoutCompleted.mockClear();
		(mockLogger.info as any).mockClear();

		// --- Second Call (Duplicate) ---
		const response2 = await handler(params);

		expect(response2.status).toBe(200);

		// Assert use case was NOT called again
		expect(mockUseCases.processCheckoutCompleted).not.toHaveBeenCalled();

		// Assert duplicate log
		expect(mockLogger.info).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.stripe_webhook.duplicate_skipped",
				details: expect.objectContaining({
					eventId: "evt_duplicate_test_123",
				}),
			}),
		);
	});
});
