import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { createEmailGatewayNoop } from "@/modules/email/infrastructure/noop/email-gateway-noop";

describe("email-gateway-noop", () => {
	describe("sendEmail", () => {
		it("throws EmailNotConfiguredError", async () => {
			const gateway = createEmailGatewayNoop();
			const mockElement = createElement("div", null, "Test");

			const promise = gateway.sendEmail({
				to: "test@example.com",
				subject: "Test",
				react: mockElement,
			});

			await expect(promise).rejects.toMatchObject({
				code: "email:not_configured",
				name: "EmailNotConfiguredError",
				message: "Email service is not configured",
			});
		});
	});
});
