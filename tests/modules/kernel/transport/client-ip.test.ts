import { describe, expect, it } from "vitest";
import { getClientIpFromHeaders } from "@/modules/kernel/transport/client-ip";

describe("modules/kernel/transport/client-ip", () => {
	it("prefers x-real-ip over cf-connecting-ip and x-forwarded-for", () => {
		const headers = new Headers({
			"x-real-ip": "198.51.100.2",
			"cf-connecting-ip": "203.0.113.50",
			"x-forwarded-for": "203.0.113.1, 198.51.100.10",
		});

		const ip = getClientIpFromHeaders(headers);

		expect(ip).toBe("198.51.100.2");
	});

	it("prefers cf-connecting-ip over x-forwarded-for", () => {
		const headers = new Headers({
			"cf-connecting-ip": "203.0.113.50",
			"x-forwarded-for": "203.0.113.1, 198.51.100.10",
		});

		const ip = getClientIpFromHeaders(headers);

		expect(ip).toBe("203.0.113.50");
	});

	it("falls back to cf-connecting-ip when x-real-ip is invalid", () => {
		const headers = new Headers({
			"x-real-ip": "not-an-ip",
			"cf-connecting-ip": "2001:db8::1",
		});

		const ip = getClientIpFromHeaders(headers);

		expect(ip).toBe("2001:db8::1");
	});

	it("falls back to x-forwarded-for when other headers are unavailable", () => {
		const headers = new Headers({
			"x-forwarded-for": "203.0.113.1, 198.51.100.10",
		});

		const ip = getClientIpFromHeaders(headers);

		expect(ip).toBe("203.0.113.1");
	});

	it("returns undefined when no valid client ip is present", () => {
		const headers = new Headers({
			"x-forwarded-for": "not-an-ip",
			"x-real-ip": "still-not-an-ip",
		});

		const ip = getClientIpFromHeaders(headers);

		expect(ip).toBeUndefined();
	});
});
