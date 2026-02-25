import { describe, expect, it } from "vitest";
import {
	asResourceSid,
	asTwilioDebuggerEventId,
	asTwilioSid,
	asUrlString,
	type ResourceSid,
	type TwilioDebuggerEventId,
	type TwilioSid,
	type UrlString,
} from "@/modules/whatsapp/domain/ids";

describe("TwilioDebuggerEventId", () => {
	it("creates from a UUID string", () => {
		const id = asTwilioDebuggerEventId("550e8400-e29b-41d4-a716-446655440000");

		expect(id).toBe("550e8400-e29b-41d4-a716-446655440000");
		expect(typeof id).toBe("string");
	});

	it("throws for empty string", () => {
		expect(() => asTwilioDebuggerEventId("")).toThrow("TwilioDebuggerEventId");
	});
});

describe("TwilioSid", () => {
	it("creates from a notification SID", () => {
		const sid = asTwilioSid("NO00000000000000000000000000000123");

		expect(sid).toBe("NO00000000000000000000000000000123");
		expect(typeof sid).toBe("string");
	});

	it("throws for empty string", () => {
		expect(() => asTwilioSid("")).toThrow("TwilioSid");
	});
});

describe("ResourceSid", () => {
	it("creates from a resource SID", () => {
		const sid = asResourceSid("CAxxx");

		expect(sid).toBe("CAxxx");
		expect(typeof sid).toBe("string");
	});

	it("throws for empty string", () => {
		expect(() => asResourceSid("")).toThrow("ResourceSid");
	});
});

describe("UrlString", () => {
	it("creates from a URL string", () => {
		const url = asUrlString("https://twilio.com/docs/errors/11200");

		expect(url).toBe("https://twilio.com/docs/errors/11200");
		expect(typeof url).toBe("string");
	});

	it("throws for empty string", () => {
		expect(() => asUrlString("")).toThrow("UrlString");
	});

	it("throws for invalid URL format", () => {
		expect(() => asUrlString("not-a-valid-url")).toThrow(
			"UrlString must be a valid URL",
		);
	});
});

describe("Type safety", () => {
	it("branded types are compatible with string at runtime", () => {
		const eventId: TwilioDebuggerEventId = asTwilioDebuggerEventId(
			"550e8400-e29b-41d4-a716-446655440000",
		);
		const sid: TwilioSid = asTwilioSid("NO00000000000000000000000000000123");
		const resourceSid: ResourceSid = asResourceSid("CAxxx");
		const url: UrlString = asUrlString("https://example.com");

		const eventIdStr: string = eventId;
		const sidStr: string = sid;
		const resourceSidStr: string = resourceSid;
		const urlStr: string = url;

		expect(eventIdStr).toBe("550e8400-e29b-41d4-a716-446655440000");
		expect(sidStr).toBe("NO00000000000000000000000000000123");
		expect(resourceSidStr).toBe("CAxxx");
		expect(urlStr).toBe("https://example.com");
	});
});
