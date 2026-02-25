import { describe, expect, it } from "vitest";
import { createDemoAdminRecipientRepository } from "@/modules/introductions/infrastructure/mongodb/demo-admin-recipient-repository";

describe("createDemoAdminRecipientRepository", () => {
	it("returns empty recipient list", async () => {
		const repo = createDemoAdminRecipientRepository();
		const recipients = await repo.listRecipients();
		expect(recipients).toEqual([]);
	});
});
