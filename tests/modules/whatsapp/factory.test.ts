import { describe, expect, it, vi } from "vitest";
import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { ContentTemplatePort } from "@/modules/whatsapp/application/ports/content-template-port";
import type { TwilioConfig } from "@/modules/whatsapp/config";
import {
	createCacheGatewayStub,
	createClockStub,
	createIdGeneratorStub,
	createTemplatePortStub,
	createTransactionRunnerStub,
	createTwilioConfigStub,
	createWhatsAppAiResponderStub,
	createWhatsAppUseCaseDeps,
} from "@/tests/support/whatsapp-test-doubles";

interface TemplateDepsOverrides {
	templatePort?: ContentTemplatePort;
	cacheGateway?: CacheGateway;
	clock?: Clock;
	twilioConfig?: TwilioConfig;
}

interface TemplateDeps {
	templatePort: ContentTemplatePort;
	cacheGateway: CacheGateway;
	clock: Clock;
	twilioConfig: TwilioConfig;
}

const createTemplateDeps = (
	overrides?: TemplateDepsOverrides,
): TemplateDeps => ({
	templatePort: overrides?.templatePort ?? createTemplatePortStub(),
	cacheGateway: overrides?.cacheGateway ?? createCacheGatewayStub(),
	clock: overrides?.clock ?? createClockStub(),
	twilioConfig: overrides?.twilioConfig ?? createTwilioConfigStub(),
});

describe("createWhatsAppUseCases", () => {
	it("returns an object with all expected use case methods", async () => {
		const { createWhatsAppUseCases } = await import(
			"@/modules/whatsapp/factory"
		);
		const useCases = createWhatsAppUseCases(createWhatsAppUseCaseDeps());

		expect(useCases).toHaveProperty("createPendingWebhookLog");
		expect(useCases).toHaveProperty("handleWhatsAppWebhook");
		expect(useCases).toHaveProperty("saveWebhookLog");

		expect(typeof useCases.createPendingWebhookLog).toBe("function");
		expect(typeof useCases.handleWhatsAppWebhook).toBe("function");
		expect(typeof useCases.saveWebhookLog).toBe("function");
	});

	it("accepts custom overrides for clock and idGenerator", async () => {
		const { createWhatsAppUseCases } = await import(
			"@/modules/whatsapp/factory"
		);
		const customClock = createClockStub();
		const customIdGenerator = createIdGeneratorStub();

		const useCases = createWhatsAppUseCases(
			createWhatsAppUseCaseDeps({
				clock: customClock,
				idGenerator: customIdGenerator,
			}),
		);

		expect(useCases).toBeDefined();
		expect(typeof useCases.handleWhatsAppWebhook).toBe("function");
	});

	it("accepts custom getUserByPhone override", async () => {
		const { createWhatsAppUseCases } = await import(
			"@/modules/whatsapp/factory"
		);
		const customGetUserByPhone = vi.fn().mockResolvedValue(null);

		const useCases = createWhatsAppUseCases(
			createWhatsAppUseCaseDeps({ getUserByPhone: customGetUserByPhone }),
		);

		expect(useCases).toBeDefined();
		expect(typeof useCases.handleWhatsAppWebhook).toBe("function");
	});

	it("accepts custom transactionRunner override", async () => {
		const { createWhatsAppUseCases } = await import(
			"@/modules/whatsapp/factory"
		);
		const customTransactionRunner = createTransactionRunnerStub();

		const useCases = createWhatsAppUseCases(
			createWhatsAppUseCaseDeps({ transactionRunner: customTransactionRunner }),
		);

		expect(useCases).toBeDefined();
		expect(typeof useCases.handleWhatsAppWebhook).toBe("function");
	});

	it("accepts custom getAdminOverrideForChat override", async () => {
		const { createWhatsAppUseCases } = await import(
			"@/modules/whatsapp/factory"
		);
		const getAdminOverrideForChat = vi.fn().mockResolvedValue(null);

		const useCases = createWhatsAppUseCases(
			createWhatsAppUseCaseDeps({ getAdminOverrideForChat }),
		);

		expect(useCases).toBeDefined();
		expect(typeof useCases.handleWhatsAppWebhook).toBe("function");
	});

	it("accepts custom aiResponder override", async () => {
		const { createWhatsAppUseCases } = await import(
			"@/modules/whatsapp/factory"
		);
		const customAiResponder = createWhatsAppAiResponderStub();

		const useCases = createWhatsAppUseCases(
			createWhatsAppUseCaseDeps({ aiResponder: customAiResponder }),
		);

		expect(useCases).toBeDefined();
		expect(typeof useCases.handleWhatsAppWebhook).toBe("function");
	});
});

describe("createTemplateUseCases", () => {
	it("returns an object with all expected template use case methods", async () => {
		const { createTemplateUseCases } = await import(
			"@/modules/whatsapp/factory"
		);
		const useCases = createTemplateUseCases(createTemplateDeps());

		expect(useCases).toHaveProperty("listTemplates");
		expect(useCases).toHaveProperty("syncTemplates");
		expect(useCases).toHaveProperty("getTemplate");
		expect(useCases).toHaveProperty("createTemplate");
		expect(useCases).toHaveProperty("submitTemplateApproval");
		expect(useCases).toHaveProperty("deleteTemplate");
		expect(useCases).toHaveProperty("sendTemplateMessage");
		expect(useCases).toHaveProperty("sendBulkTemplateMessages");

		expect(typeof useCases.listTemplates).toBe("function");
		expect(typeof useCases.syncTemplates).toBe("function");
		expect(typeof useCases.getTemplate).toBe("function");
		expect(typeof useCases.createTemplate).toBe("function");
		expect(typeof useCases.submitTemplateApproval).toBe("function");
		expect(typeof useCases.deleteTemplate).toBe("function");
		expect(typeof useCases.sendTemplateMessage).toBe("function");
		expect(typeof useCases.sendBulkTemplateMessages).toBe("function");
	});

	it("accepts custom templatePort override", async () => {
		const { createTemplateUseCases } = await import(
			"@/modules/whatsapp/factory"
		);
		const customTemplatePort = createTemplatePortStub();

		const useCases = createTemplateUseCases(
			createTemplateDeps({ templatePort: customTemplatePort }),
		);

		expect(useCases).toBeDefined();
		expect(typeof useCases.listTemplates).toBe("function");
	});

	it("accepts custom cacheGateway override", async () => {
		const { createTemplateUseCases } = await import(
			"@/modules/whatsapp/factory"
		);
		const customCacheGateway = createCacheGatewayStub();

		const useCases = createTemplateUseCases(
			createTemplateDeps({ cacheGateway: customCacheGateway }),
		);

		expect(useCases).toBeDefined();
		expect(typeof useCases.syncTemplates).toBe("function");
	});

	it("accepts custom clock override", async () => {
		const { createTemplateUseCases } = await import(
			"@/modules/whatsapp/factory"
		);
		const customClock = createClockStub();

		const useCases = createTemplateUseCases(
			createTemplateDeps({ clock: customClock }),
		);

		expect(useCases).toBeDefined();
		expect(typeof useCases.syncTemplates).toBe("function");
	});

	it("accepts all overrides together", async () => {
		const { createTemplateUseCases } = await import(
			"@/modules/whatsapp/factory"
		);
		const customTemplatePort = createTemplatePortStub();
		const customCacheGateway = createCacheGatewayStub();
		const customClock = createClockStub();
		const customTwilioConfig = createTwilioConfigStub();

		const useCases = createTemplateUseCases(
			createTemplateDeps({
				templatePort: customTemplatePort,
				cacheGateway: customCacheGateway,
				clock: customClock,
				twilioConfig: customTwilioConfig,
			}),
		);

		expect(useCases).toBeDefined();
		expect(typeof useCases.listTemplates).toBe("function");
		expect(typeof useCases.syncTemplates).toBe("function");
		expect(typeof useCases.getTemplate).toBe("function");
	});
});
