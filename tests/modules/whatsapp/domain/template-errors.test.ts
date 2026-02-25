import { describe, expect, it } from "vitest";
import { AppError } from "@/modules/kernel/domain/errors";
import type { ContentSid } from "@/modules/whatsapp/domain/template";
import {
	BulkSendLimitExceededError,
	TemplateDuplicateNameError,
	TemplateNotApprovedError,
	TemplateNotDeletableError,
	TemplateNotFoundError,
	TemplateNotSubmittableError,
	TemplateSyncCooldownError,
	TemplateValidationError,
	TemplateVariableMappingError,
	TwilioContentApiError,
} from "@/modules/whatsapp/domain/template-errors";
import type { ValidationIssue } from "@/modules/whatsapp/domain/template-validation";

const validSid = "HX1234567890abcdef1234567890abcdef" as ContentSid;

describe("template domain errors", () => {
	describe("TemplateNotFoundError", () => {
		it("extends AppError", () => {
			const error = new TemplateNotFoundError(validSid);
			expect(error).toBeInstanceOf(AppError);
		});

		it("has correct error code", () => {
			const error = new TemplateNotFoundError(validSid);
			expect(error.code).toBe("template:not_found");
		});

		it("has not_found category", () => {
			const error = new TemplateNotFoundError(validSid);
			expect(error.category).toBe("not_found");
		});

		it("includes SID in message", () => {
			const error = new TemplateNotFoundError(validSid);
			expect(error.message).toContain(validSid);
		});

		it("includes SID in details", () => {
			const error = new TemplateNotFoundError(validSid);
			expect(error.details).toEqual({ sid: validSid });
		});

		it("has correct name", () => {
			const error = new TemplateNotFoundError(validSid);
			expect(error.name).toBe("TemplateNotFoundError");
		});

		it("accepts string SID", () => {
			const error = new TemplateNotFoundError("HXabcdef");
			expect(error.message).toContain("HXabcdef");
		});
	});

	describe("TemplateValidationError", () => {
		const issues: ValidationIssue[] = [
			{ field: "friendlyName", message: "Name is required", severity: "error" },
			{ field: "body", message: "Body too long", severity: "error" },
		];

		it("extends AppError", () => {
			const error = new TemplateValidationError(issues);
			expect(error).toBeInstanceOf(AppError);
		});

		it("has correct error code", () => {
			const error = new TemplateValidationError(issues);
			expect(error.code).toBe("template:validation_failed");
		});

		it("has bad_request category", () => {
			const error = new TemplateValidationError(issues);
			expect(error.category).toBe("bad_request");
		});

		it("includes error messages in message", () => {
			const error = new TemplateValidationError(issues);
			expect(error.message).toContain("Name is required");
			expect(error.message).toContain("Body too long");
		});

		it("stores issues array", () => {
			const error = new TemplateValidationError(issues);
			expect(error.issues).toEqual(issues);
		});

		it("includes issues in details", () => {
			const error = new TemplateValidationError(issues);
			expect(error.details).toEqual({ issues });
		});

		it("filters only error severity for message", () => {
			const mixedIssues: ValidationIssue[] = [
				{ field: "body", message: "Error message", severity: "error" },
				{ field: "name", message: "Warning message", severity: "warning" },
			];
			const error = new TemplateValidationError(mixedIssues);
			expect(error.message).toContain("Error message");
			expect(error.message).not.toContain("Warning message");
		});

		it("has correct name", () => {
			const error = new TemplateValidationError(issues);
			expect(error.name).toBe("TemplateValidationError");
		});
	});

	describe("TemplateNotSubmittableError", () => {
		it("extends AppError", () => {
			const error = new TemplateNotSubmittableError(validSid, "approved");
			expect(error).toBeInstanceOf(AppError);
		});

		it("has correct error code", () => {
			const error = new TemplateNotSubmittableError(validSid, "pending");
			expect(error.code).toBe("template:not_submittable");
		});

		it("has bad_request category", () => {
			const error = new TemplateNotSubmittableError(validSid, "approved");
			expect(error.category).toBe("bad_request");
		});

		it("includes SID and status in message", () => {
			const error = new TemplateNotSubmittableError(validSid, "approved");
			expect(error.message).toContain(validSid);
			expect(error.message).toContain("approved");
		});

		it("includes SID and currentStatus in details", () => {
			const error = new TemplateNotSubmittableError(validSid, "pending");
			expect(error.details).toEqual({
				sid: validSid,
				currentStatus: "pending",
			});
		});

		it("has correct name", () => {
			const error = new TemplateNotSubmittableError(validSid, "approved");
			expect(error.name).toBe("TemplateNotSubmittableError");
		});
	});

	describe("TemplateNotDeletableError", () => {
		it("extends AppError", () => {
			const error = new TemplateNotDeletableError(validSid, "approved");
			expect(error).toBeInstanceOf(AppError);
		});

		it("has correct error code", () => {
			const error = new TemplateNotDeletableError(validSid, "approved");
			expect(error.code).toBe("template:not_deletable");
		});

		it("has bad_request category", () => {
			const error = new TemplateNotDeletableError(validSid, "pending");
			expect(error.category).toBe("bad_request");
		});

		it("includes SID and status in message", () => {
			const error = new TemplateNotDeletableError(validSid, "approved");
			expect(error.message).toContain(validSid);
			expect(error.message).toContain("approved");
		});

		it("includes SID and currentStatus in details", () => {
			const error = new TemplateNotDeletableError(validSid, "approved");
			expect(error.details).toEqual({
				sid: validSid,
				currentStatus: "approved",
			});
		});

		it("has correct name", () => {
			const error = new TemplateNotDeletableError(validSid, "approved");
			expect(error.name).toBe("TemplateNotDeletableError");
		});
	});

	describe("TemplateNotApprovedError", () => {
		it("extends AppError", () => {
			const error = new TemplateNotApprovedError(validSid, "draft");
			expect(error).toBeInstanceOf(AppError);
		});

		it("has correct error code", () => {
			const error = new TemplateNotApprovedError(validSid, "pending");
			expect(error.code).toBe("template:not_approved");
		});

		it("has bad_request category", () => {
			const error = new TemplateNotApprovedError(validSid, "draft");
			expect(error.category).toBe("bad_request");
		});

		it("includes SID and status in message", () => {
			const error = new TemplateNotApprovedError(validSid, "rejected");
			expect(error.message).toContain(validSid);
			expect(error.message).toContain("rejected");
			expect(error.message).toContain("not approved for sending");
		});

		it("includes SID and currentStatus in details", () => {
			const error = new TemplateNotApprovedError(validSid, "draft");
			expect(error.details).toEqual({ sid: validSid, currentStatus: "draft" });
		});

		it("has correct name", () => {
			const error = new TemplateNotApprovedError(validSid, "draft");
			expect(error.name).toBe("TemplateNotApprovedError");
		});
	});

	describe("TemplateDuplicateNameError", () => {
		it("extends AppError", () => {
			const error = new TemplateDuplicateNameError("my_template");
			expect(error).toBeInstanceOf(AppError);
		});

		it("has correct error code", () => {
			const error = new TemplateDuplicateNameError("my_template");
			expect(error.code).toBe("template:duplicate_name");
		});

		it("has conflict category", () => {
			const error = new TemplateDuplicateNameError("my_template");
			expect(error.category).toBe("conflict");
		});

		it("includes friendly name in message", () => {
			const error = new TemplateDuplicateNameError("order_confirmation");
			expect(error.message).toContain("order_confirmation");
			expect(error.message).toContain("already exists");
		});

		it("includes friendlyName in details", () => {
			const error = new TemplateDuplicateNameError("my_template");
			expect(error.details).toEqual({ friendlyName: "my_template" });
		});

		it("has correct name", () => {
			const error = new TemplateDuplicateNameError("my_template");
			expect(error.name).toBe("TemplateDuplicateNameError");
		});
	});

	describe("TemplateSyncCooldownError", () => {
		it("extends AppError", () => {
			const error = new TemplateSyncCooldownError(30);
			expect(error).toBeInstanceOf(AppError);
		});

		it("has correct error code", () => {
			const error = new TemplateSyncCooldownError(60);
			expect(error.code).toBe("template:sync_cooldown");
		});

		it("has rate_limit category", () => {
			const error = new TemplateSyncCooldownError(45);
			expect(error.category).toBe("rate_limit");
		});

		it("includes remaining seconds in message", () => {
			const error = new TemplateSyncCooldownError(120);
			expect(error.message).toContain("120");
			expect(error.message).toContain("seconds");
		});

		it("stores remainingSeconds property", () => {
			const error = new TemplateSyncCooldownError(90);
			expect(error.remainingSeconds).toBe(90);
		});

		it("includes remainingSeconds in details", () => {
			const error = new TemplateSyncCooldownError(30);
			expect(error.details).toEqual({ remainingSeconds: 30 });
		});

		it("has correct name", () => {
			const error = new TemplateSyncCooldownError(30);
			expect(error.name).toBe("TemplateSyncCooldownError");
		});
	});

	describe("BulkSendLimitExceededError", () => {
		it("extends AppError", () => {
			const error = new BulkSendLimitExceededError(150, 100);
			expect(error).toBeInstanceOf(AppError);
		});

		it("has correct error code", () => {
			const error = new BulkSendLimitExceededError(200, 100);
			expect(error.code).toBe("template:bulk_send_limit");
		});

		it("has bad_request category", () => {
			const error = new BulkSendLimitExceededError(500, 100);
			expect(error.category).toBe("bad_request");
		});

		it("includes counts in message", () => {
			const error = new BulkSendLimitExceededError(250, 100);
			expect(error.message).toContain("250");
			expect(error.message).toContain("100");
		});

		it("includes requestedCount and maxAllowed in details", () => {
			const error = new BulkSendLimitExceededError(150, 100);
			expect(error.details).toEqual({ requestedCount: 150, maxAllowed: 100 });
		});

		it("has correct name", () => {
			const error = new BulkSendLimitExceededError(150, 100);
			expect(error.name).toBe("BulkSendLimitExceededError");
		});
	});

	describe("TemplateVariableMappingError", () => {
		it("extends AppError", () => {
			const error = new TemplateVariableMappingError([1, 2]);
			expect(error).toBeInstanceOf(AppError);
		});

		it("has correct error code", () => {
			const error = new TemplateVariableMappingError([1]);
			expect(error.code).toBe("template:variable_mapping_incomplete");
		});

		it("has bad_request category", () => {
			const error = new TemplateVariableMappingError([1, 3]);
			expect(error.category).toBe("bad_request");
		});

		it("formats variable placeholders in message", () => {
			const error = new TemplateVariableMappingError([1, 2, 3]);
			expect(error.message).toContain("{{1}}");
			expect(error.message).toContain("{{2}}");
			expect(error.message).toContain("{{3}}");
		});

		it("includes missingIndices in details", () => {
			const error = new TemplateVariableMappingError([2, 5]);
			expect(error.details).toEqual({ missingIndices: [2, 5] });
		});

		it("has correct name", () => {
			const error = new TemplateVariableMappingError([1]);
			expect(error.name).toBe("TemplateVariableMappingError");
		});

		describe("with aggregated recipient failures", () => {
			const recipientFailures = [
				{ recipientIndex: 0, missingIndices: [1, 2] },
				{ recipientId: "user-123", recipientIndex: 2, missingIndices: [1] },
				{ recipientIndex: 5, missingIndices: [2, 3] },
			];

			it("stores recipientFailures property", () => {
				const error = new TemplateVariableMappingError(
					[1, 2, 3],
					recipientFailures,
				);
				expect(error.recipientFailures).toEqual(recipientFailures);
			});

			it("includes recipientFailures in details", () => {
				const error = new TemplateVariableMappingError(
					[1, 2, 3],
					recipientFailures,
				);
				expect(error.details).toEqual({
					missingIndices: [1, 2, 3],
					recipientFailures,
				});
			});

			it("formats message with recipient count", () => {
				const error = new TemplateVariableMappingError(
					[1, 2, 3],
					recipientFailures,
				);
				expect(error.message).toContain("3 recipient(s)");
			});

			it("includes recipient IDs when provided", () => {
				const error = new TemplateVariableMappingError(
					[1, 2, 3],
					recipientFailures,
				);
				expect(error.message).toContain("[user-123]");
			});

			it("uses index for recipients without ID", () => {
				const error = new TemplateVariableMappingError(
					[1, 2, 3],
					recipientFailures,
				);
				expect(error.message).toContain("[index 0]");
				expect(error.message).toContain("[index 5]");
			});

			it("includes variable placeholders for each recipient", () => {
				const error = new TemplateVariableMappingError(
					[1, 2, 3],
					recipientFailures,
				);
				expect(error.message).toContain("{{1}}, {{2}}");
				expect(error.message).toContain("{{2}}, {{3}}");
			});

			it("does not set recipientFailures when not provided", () => {
				const error = new TemplateVariableMappingError([1, 2]);
				expect(error.recipientFailures).toBeUndefined();
			});
		});
	});

	describe("TwilioContentApiError", () => {
		it("extends AppError", () => {
			const error = new TwilioContentApiError({ message: "API failed" });
			expect(error).toBeInstanceOf(AppError);
		});

		it("has correct error code", () => {
			const error = new TwilioContentApiError({ message: "API error" });
			expect(error.code).toBe("template:twilio_api_error");
		});

		it("has system category", () => {
			const error = new TwilioContentApiError({ message: "System error" });
			expect(error.category).toBe("system");
		});

		it("stores twilioCode when provided", () => {
			const error = new TwilioContentApiError({
				message: "Rate limited",
				twilioCode: 20_429,
			});
			expect(error.twilioCode).toBe(20_429);
		});

		it("stores twilioMoreInfo when provided", () => {
			const error = new TwilioContentApiError({
				message: "Error",
				twilioMoreInfo: "https://twilio.com/docs/errors/20429",
			});
			expect(error.twilioMoreInfo).toBe("https://twilio.com/docs/errors/20429");
		});

		it("stores cause when provided", () => {
			const error = new TwilioContentApiError({
				message: "Wrapped error",
				cause: "Original error message",
			});
			expect(error.cause).toBe("Original error message");
		});

		it("includes all twilio details in details", () => {
			const error = new TwilioContentApiError({
				message: "Full error",
				twilioCode: 20_001,
				twilioMoreInfo: "https://twilio.com/docs",
			});
			expect(error.details).toEqual({
				twilioCode: 20_001,
				twilioMoreInfo: "https://twilio.com/docs",
			});
		});

		it("does not set optional properties when not provided", () => {
			const error = new TwilioContentApiError({ message: "Basic error" });
			expect(error.twilioCode).toBeUndefined();
			expect(error.twilioMoreInfo).toBeUndefined();
		});

		it("has correct name", () => {
			const error = new TwilioContentApiError({ message: "Test" });
			expect(error.name).toBe("TwilioContentApiError");
		});
	});
});
