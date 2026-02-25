import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

function collectText(node: unknown): string {
	if (node === null || node === undefined || typeof node === "boolean") {
		return "";
	}
	if (typeof node === "string" || typeof node === "number") {
		return String(node);
	}
	if (Array.isArray(node)) {
		return node.map(collectText).join("");
	}
	if (
		typeof node === "object" &&
		"props" in node &&
		node.props &&
		typeof node.props === "object" &&
		"children" in node.props
	) {
		return collectText(node.props.children);
	}

	return "";
}

function collectPropValues(node: unknown, propName: string): string[] {
	if (node === null || node === undefined || typeof node === "boolean") {
		return [];
	}
	if (typeof node === "string" || typeof node === "number") {
		return [];
	}
	if (Array.isArray(node)) {
		return node.flatMap((item) => collectPropValues(item, propName));
	}
	if (typeof node === "object") {
		const propsValues = "props" in node && node.props ? [node.props] : [];
		const ownValue =
			propName in node && typeof node[propName] === "string"
				? [node[propName]]
				: [];
		const nestedFromEntries = Object.values(node).flatMap((value) =>
			collectPropValues(value, propName),
		);
		const nestedFromProps = propsValues.flatMap((props) =>
			collectPropValues(props, propName),
		);

		return [...ownValue, ...nestedFromEntries, ...nestedFromProps].filter(
			(value): value is string => typeof value === "string",
		);
	}

	return [];
}

describe("modules/email/templates/invite-email-template", () => {
	beforeEach(() => {
		vi.resetModules();
	});

	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it("uses avatarName and includes deliverability-friendly copy", async () => {
		const { InviteEmailTemplate } = await import(
			"@/modules/email/templates/invite-email-template"
		);
		const text = collectText(
			InviteEmailTemplate({
				recipientName: "Taylor",
				whatsappUrl: "https://example.com/wa",
				expiresAt: new Date("2024-01-01T00:00:00Z"),
				avatarName: "Fred",
				brandName: "COOLHAUS",
			}),
		);

		expect(text).toContain("I’m Fred, your Sovereign Lifestyle concierge.");
		expect(text).toContain("— Fred");
		expect(text).toContain(
			"You are receiving this email because a membership invitation was requested for this address.",
		);
		expect(text).toContain(
			"This invitation link is reserved for you and expires on January 1, 2024 at 12:00 AM (UTC).",
		);
		expect(text).toContain("https://example.com/wa");
	});

	it("uses a generic logo alt text when brandName is absent", async () => {
		const { InviteEmailTemplate } = await import(
			"@/modules/email/templates/invite-email-template"
		);
		const element = InviteEmailTemplate({
			recipientName: "Taylor",
			whatsappUrl: "https://example.com/wa",
			expiresAt: new Date("2024-01-01T00:00:00Z"),
			avatarName: "Fred",
			brandImageUrl: "https://example.com/logo.png",
		});

		expect(collectPropValues(element, "alt")).toContain("Brand logo");
	});
});
