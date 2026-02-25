import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("modules/external-users/config/server", () => {
	const originalApiKey = process.env.ATTIO_API_KEY;
	const originalListId = process.env.ATTIO_LIST_ID;
	const originalInviteStatusId = process.env.ATTIO_INVITE_STATUS_ID;
	const originalPostPaymentStatusId = process.env.ATTIO_POST_PAYMENT_STATUS_ID;

	beforeEach(() => {
		vi.resetModules();
		vi.unstubAllEnvs();
		delete process.env.ATTIO_API_KEY;
		delete process.env.ATTIO_LIST_ID;
		delete process.env.ATTIO_INVITE_STATUS_ID;
		delete process.env.ATTIO_POST_PAYMENT_STATUS_ID;
	});

	afterEach(() => {
		vi.unstubAllEnvs();
		if (originalApiKey === undefined) {
			delete process.env.ATTIO_API_KEY;
		} else {
			process.env.ATTIO_API_KEY = originalApiKey;
		}

		if (originalListId === undefined) {
			delete process.env.ATTIO_LIST_ID;
		} else {
			process.env.ATTIO_LIST_ID = originalListId;
		}

		if (originalInviteStatusId === undefined) {
			delete process.env.ATTIO_INVITE_STATUS_ID;
		} else {
			process.env.ATTIO_INVITE_STATUS_ID = originalInviteStatusId;
		}

		if (originalPostPaymentStatusId === undefined) {
			delete process.env.ATTIO_POST_PAYMENT_STATUS_ID;
			return;
		}
		process.env.ATTIO_POST_PAYMENT_STATUS_ID = originalPostPaymentStatusId;
	});

	it("returns config when ATTIO_API_KEY is configured", async () => {
		vi.stubEnv("ATTIO_API_KEY", "attio-api-key");

		const { getAttioExternalUserAuthorityConfig } = await import(
			"@/modules/external-users/config/server"
		);

		expect(getAttioExternalUserAuthorityConfig()).toEqual({
			apiKey: "attio-api-key",
		});
	});

	it("returns null when ATTIO_API_KEY is missing", async () => {
		const { getAttioExternalUserAuthorityConfig } = await import(
			"@/modules/external-users/config/server"
		);

		expect(getAttioExternalUserAuthorityConfig()).toBeNull();
	});

	it("returns null when ATTIO_API_KEY is present but blank", async () => {
		vi.stubEnv("ATTIO_API_KEY", "   ");

		const { getAttioExternalUserAuthorityConfig } = await import(
			"@/modules/external-users/config/server"
		);

		expect(getAttioExternalUserAuthorityConfig()).toBeNull();
	});

	it("returns list config when ATTIO_API_KEY and ATTIO_LIST_ID are configured", async () => {
		vi.stubEnv("ATTIO_API_KEY", "attio-api-key");
		vi.stubEnv("ATTIO_LIST_ID", "list-123");
		vi.stubEnv("ATTIO_INVITE_STATUS_ID", "status-invited");

		const { getAttioListAuthorityConfig } = await import(
			"@/modules/external-users/config/server"
		);

		expect(getAttioListAuthorityConfig()).toEqual({
			apiKey: "attio-api-key",
			listId: "list-123",
			inviteStatusId: "status-invited",
			postPaymentStatusId: undefined,
		});
	});

	it("returns list config with undefined inviteStatusId when ATTIO_INVITE_STATUS_ID is blank", async () => {
		vi.stubEnv("ATTIO_API_KEY", "attio-api-key");
		vi.stubEnv("ATTIO_LIST_ID", "list-123");
		vi.stubEnv("ATTIO_INVITE_STATUS_ID", "   ");

		const { getAttioListAuthorityConfig } = await import(
			"@/modules/external-users/config/server"
		);

		expect(getAttioListAuthorityConfig()).toEqual({
			apiKey: "attio-api-key",
			listId: "list-123",
			inviteStatusId: undefined,
			postPaymentStatusId: undefined,
		});
	});

	it("returns list config with postPaymentStatusId when ATTIO_POST_PAYMENT_STATUS_ID is configured", async () => {
		vi.stubEnv("ATTIO_API_KEY", "attio-api-key");
		vi.stubEnv("ATTIO_LIST_ID", "list-123");
		vi.stubEnv("ATTIO_POST_PAYMENT_STATUS_ID", "status-post-payment");

		const { getAttioListAuthorityConfig } = await import(
			"@/modules/external-users/config/server"
		);

		expect(getAttioListAuthorityConfig()).toEqual({
			apiKey: "attio-api-key",
			listId: "list-123",
			inviteStatusId: undefined,
			postPaymentStatusId: "status-post-payment",
		});
	});

	it("returns null list config when ATTIO_LIST_ID is missing", async () => {
		vi.stubEnv("ATTIO_API_KEY", "attio-api-key");

		const { getAttioListAuthorityConfig } = await import(
			"@/modules/external-users/config/server"
		);

		expect(getAttioListAuthorityConfig()).toBeNull();
	});
});
