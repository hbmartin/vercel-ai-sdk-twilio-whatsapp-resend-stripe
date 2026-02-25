import { describe, expect, it } from "vitest";
import {
	isPendingPaymentUserStatus,
	parseUserRecord,
	userStatusSchema,
} from "@/modules/users/domain";

describe("parseUserRecord", () => {
	const baseRecord = {
		id: "user-1",
		email: "User@Example.com",
		phone: "+15555550123",
		name: "Test User",
		kind: "internal",
		status: "active",
	};

	it("parses internal user records", () => {
		const user = parseUserRecord(baseRecord);

		expect(user.kind).toBe("internal");
		expect(user.name).toBe("Test User");
		expect(user.email).toBe("user@example.com");
	});

	it("parses external user records with required fields", () => {
		const user = parseUserRecord({
			...baseRecord,
			kind: "external",
			externalSource: "okta",
			externalRef: "okta-123",
			lastExternalVerificationAt: null,
		});

		expect(user.kind).toBe("external");
		expect(user.externalSource).toBe("okta");
		expect(user.externalRef).toBe("okta-123");
	});

	it("rejects unknown kind values", () => {
		expect(() =>
			parseUserRecord({
				...baseRecord,
				kind: "legacy",
			}),
		).toThrow();
	});

	it("rejects external users missing external identity", () => {
		expect(() =>
			parseUserRecord({
				...baseRecord,
				kind: "external",
				externalSource: "okta",
			}),
		).toThrow();
	});
});

describe("user status helpers", () => {
	it("accepts payment_link_sending status", () => {
		expect(userStatusSchema.parse("payment_link_sending")).toBe(
			"payment_link_sending",
		);
	});

	it("treats payment_link_sending as pending", () => {
		expect(isPendingPaymentUserStatus("payment_link_sending")).toBe(true);
	});
});
