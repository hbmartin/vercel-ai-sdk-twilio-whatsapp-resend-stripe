import { describe, expect, it } from "vitest";
import {
	mapActionsToButtons,
	mapDomainButtonsToTwilioActions,
} from "@/modules/whatsapp/infrastructure/twilio/content-types/buttons";

describe("buttons", () => {
	describe("mapActionsToButtons", () => {
		it("returns empty array for undefined actions", () => {
			const result = mapActionsToButtons(undefined);
			expect(result).toEqual([]);
		});

		it("returns empty array for empty actions", () => {
			const result = mapActionsToButtons([]);
			expect(result).toEqual([]);
		});

		it("maps URL action type", () => {
			const result = mapActionsToButtons([
				{ type: "URL", title: "Visit Site", url: "https://example.com" },
			]);

			expect(result).toEqual([
				{ type: "URL", text: "Visit Site", url: "https://example.com" },
			]);
		});

		it("maps URL action type case-insensitively", () => {
			const result = mapActionsToButtons([
				{ type: "url", title: "Visit", url: "https://example.com" },
			]);

			expect(result).toEqual([
				{ type: "URL", text: "Visit", url: "https://example.com" },
			]);
		});

		it("maps PHONE_NUMBER action type", () => {
			const result = mapActionsToButtons([
				{ type: "PHONE_NUMBER", title: "Call Us", phone: "+15551234567" },
			]);

			expect(result).toEqual([
				{ type: "PHONE_NUMBER", text: "Call Us", phoneNumber: "+15551234567" },
			]);
		});

		it("maps PHONE action type to PHONE_NUMBER", () => {
			const result = mapActionsToButtons([
				{ type: "PHONE", title: "Call", phone: "+15551234567" },
			]);

			expect(result).toEqual([
				{ type: "PHONE_NUMBER", text: "Call", phoneNumber: "+15551234567" },
			]);
		});

		it("maps unknown action types to QUICK_REPLY", () => {
			const result = mapActionsToButtons([
				{ type: "QUICK_REPLY", title: "Yes" },
			]);

			expect(result).toEqual([{ type: "QUICK_REPLY", text: "Yes" }]);
		});

		it("maps arbitrary unknown types to QUICK_REPLY", () => {
			const result = mapActionsToButtons([
				{ type: "SOMETHING_ELSE", title: "Click Me" },
			]);

			expect(result).toEqual([{ type: "QUICK_REPLY", text: "Click Me" }]);
		});

		it("handles missing title", () => {
			const result = mapActionsToButtons([{ type: "QUICK_REPLY" }]);

			expect(result).toEqual([{ type: "QUICK_REPLY", text: "" }]);
		});

		it("maps multiple actions", () => {
			const result = mapActionsToButtons([
				{ type: "URL", title: "Website", url: "https://example.com" },
				{ type: "PHONE_NUMBER", title: "Call", phone: "+15551234567" },
				{ type: "QUICK_REPLY", title: "Reply" },
			]);

			expect(result).toHaveLength(3);
			expect(result[0]).toEqual({
				type: "URL",
				text: "Website",
				url: "https://example.com",
			});
			expect(result[1]).toEqual({
				type: "PHONE_NUMBER",
				text: "Call",
				phoneNumber: "+15551234567",
			});
			expect(result[2]).toEqual({ type: "QUICK_REPLY", text: "Reply" });
		});
	});

	describe("mapDomainButtonsToTwilioActions", () => {
		it("returns empty array for undefined buttons", () => {
			const result = mapDomainButtonsToTwilioActions(undefined);
			expect(result).toEqual([]);
		});

		it("returns empty array for empty buttons", () => {
			const result = mapDomainButtonsToTwilioActions([]);
			expect(result).toEqual([]);
		});

		it("maps URL button", () => {
			const result = mapDomainButtonsToTwilioActions([
				{ type: "URL", text: "Visit", url: "https://example.com" },
			]);

			expect(result).toEqual([
				{ type: "URL", title: "Visit", url: "https://example.com" },
			]);
		});

		it("maps PHONE_NUMBER button", () => {
			const result = mapDomainButtonsToTwilioActions([
				{ type: "PHONE_NUMBER", text: "Call Us", phoneNumber: "+15551234567" },
			]);

			expect(result).toEqual([
				{ type: "PHONE_NUMBER", title: "Call Us", phone: "+15551234567" },
			]);
		});

		it("maps QUICK_REPLY button without url or phone", () => {
			const result = mapDomainButtonsToTwilioActions([
				{ type: "QUICK_REPLY", text: "Yes" },
			]);

			expect(result).toEqual([{ type: "QUICK_REPLY", title: "Yes" }]);
		});

		it("maps multiple buttons", () => {
			const result = mapDomainButtonsToTwilioActions([
				{ type: "URL", text: "Link", url: "https://example.com" },
				{ type: "PHONE_NUMBER", text: "Phone", phoneNumber: "+15559876543" },
				{ type: "QUICK_REPLY", text: "OK" },
			]);

			expect(result).toHaveLength(3);
			expect(result[0]).toEqual({
				type: "URL",
				title: "Link",
				url: "https://example.com",
			});
			expect(result[1]).toEqual({
				type: "PHONE_NUMBER",
				title: "Phone",
				phone: "+15559876543",
			});
			expect(result[2]).toEqual({ type: "QUICK_REPLY", title: "OK" });
		});
	});
});
