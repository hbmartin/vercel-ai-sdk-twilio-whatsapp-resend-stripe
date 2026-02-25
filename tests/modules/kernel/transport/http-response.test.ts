import { describe, expect, it } from "vitest";
import {
	createJsonUtf8Response,
	createMethodNotAllowedResponse,
	createTextUtf8Response,
	JSON_UTF8_CONTENT_TYPE,
	TEXT_PLAIN_UTF8_CONTENT_TYPE,
	TEXT_XML_UTF8_CONTENT_TYPE,
} from "@/modules/kernel/transport/http-response";

describe("http-response helpers", () => {
	describe("createJsonUtf8Response", () => {
		it("serializes JSON and sets explicit UTF-8 content type", async () => {
			const response = createJsonUtf8Response({
				body: { ok: true, value: 1 },
				status: 200,
			});

			expect(response.status).toBe(200);
			expect(response.headers.get("Content-Type")).toBe(JSON_UTF8_CONTENT_TYPE);
			expect(await response.json()).toEqual({ ok: true, value: 1 });
		});

		it("overrides existing Content-Type while preserving other headers", () => {
			const response = createJsonUtf8Response({
				body: { ok: true },
				status: 201,
				headers: {
					"Content-Type": "application/problem+json",
					"X-Test": "true",
				},
			});

			expect(response.status).toBe(201);
			expect(response.headers.get("Content-Type")).toBe(JSON_UTF8_CONTENT_TYPE);
			expect(response.headers.get("X-Test")).toBe("true");
		});
	});

	describe("createTextUtf8Response", () => {
		it("returns plain text with UTF-8 content type", async () => {
			const response = createTextUtf8Response({
				body: "Unauthorized",
				status: 401,
				contentType: TEXT_PLAIN_UTF8_CONTENT_TYPE,
			});

			expect(response.status).toBe(401);
			expect(response.headers.get("Content-Type")).toBe(
				TEXT_PLAIN_UTF8_CONTENT_TYPE,
			);
			expect(await response.text()).toBe("Unauthorized");
		});

		it("returns XML with UTF-8 content type", async () => {
			const response = createTextUtf8Response({
				body: "<Response></Response>",
				status: 200,
				contentType: TEXT_XML_UTF8_CONTENT_TYPE,
			});

			expect(response.status).toBe(200);
			expect(response.headers.get("Content-Type")).toBe(
				TEXT_XML_UTF8_CONTENT_TYPE,
			);
			expect(await response.text()).toBe("<Response></Response>");
		});
	});

	describe("createMethodNotAllowedResponse", () => {
		it("returns 405 with Allow header and UTF-8 plain text", async () => {
			const response = createMethodNotAllowedResponse({
				allow: ["POST", "OPTIONS"],
			});

			expect(response.status).toBe(405);
			expect(response.headers.get("Allow")).toBe("POST, OPTIONS");
			expect(response.headers.get("Content-Type")).toBe(
				TEXT_PLAIN_UTF8_CONTENT_TYPE,
			);
			expect(await response.text()).toBe("Method Not Allowed");
		});

		it("supports a custom message body", async () => {
			const response = createMethodNotAllowedResponse({
				allow: ["GET"],
				body: "Unsupported method",
			});

			expect(response.status).toBe(405);
			expect(response.headers.get("Allow")).toBe("GET");
			expect(await response.text()).toBe("Unsupported method");
		});
	});
});
