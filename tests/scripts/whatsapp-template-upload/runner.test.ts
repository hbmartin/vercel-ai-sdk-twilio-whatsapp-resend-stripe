import { describe, expect, it, vi } from "vitest";
import { ValidationError } from "@/modules/kernel/domain";
import type { TemplateUseCases, ValidationIssue } from "@/modules/whatsapp";
import { parseContentSid } from "@/modules/whatsapp/domain/template";
import { TemplateValidationError } from "@/modules/whatsapp/domain/template-errors";
import { runBulkTemplateUpload } from "@/scripts/whatsapp-template-upload/runner";

function buildTemplate(overrides: Record<string, unknown> = {}) {
	return {
		sid: parseContentSid("HX1234567890abcdef1234567890abcdef"),
		friendlyName: "template_one",
		language: "en",
		body: "Hello {{1}}",
		contentType: "twilio/text" as const,
		variables: [{ index: 1 }],
		approvalStatus: "draft" as const,
		dateCreated: new Date("2026-02-13T10:00:00.000Z"),
		dateUpdated: new Date("2026-02-13T10:00:00.000Z"),
		...overrides,
	};
}

function buildTemplateSummary(overrides: Record<string, unknown> = {}) {
	return {
		sid: parseContentSid("HXaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"),
		friendlyName: "existing_template",
		language: "en",
		contentType: "twilio/text" as const,
		approvalStatus: "approved" as const,
		variableCount: 1,
		dateCreated: new Date("2026-02-13T10:00:00.000Z"),
		dateUpdated: new Date("2026-02-13T10:00:00.000Z"),
		...overrides,
	};
}

function buildTemplateUseCases(
	overrides: Partial<
		Pick<TemplateUseCases, "listTemplates" | "createTemplate">
	> = {},
): Pick<TemplateUseCases, "listTemplates" | "createTemplate"> {
	return {
		listTemplates: vi.fn().mockResolvedValue({ templates: [] }),
		createTemplate: vi.fn().mockResolvedValue({
			template: buildTemplate(),
			warnings: [],
			submittedForApproval: true,
			autoSubmitError: undefined,
		}),
		...overrides,
	};
}

describe("runBulkTemplateUpload", () => {
	it("uploads valid rows and marks them as created + submitted", async () => {
		const templateUseCases = buildTemplateUseCases();

		const report = await runBulkTemplateUpload(
			{
				inputFile: "/workspace/input.json",
				format: "json",
				dryRun: false,
			},
			{
				templateUseCases,
				readFileUtf8: vi.fn().mockResolvedValue(
					JSON.stringify([
						{
							friendlyName: "welcome_message",
							language: "en",
							category: "UTILITY",
							body: "Hello {{1}}",
						},
					]),
				),
			},
		);

		expect(report.summary.createdSubmitted).toBe(1);
		expect(report.summary.failed).toBe(0);
		expect(report.results[0]?.status).toBe("created_submitted");
		expect(templateUseCases.createTemplate).toHaveBeenCalledTimes(1);
	});

	it("renames duplicates using _vN across existing and in-run names", async () => {
		const createdNames: string[] = [];
		const templateUseCases = buildTemplateUseCases({
			listTemplates: vi.fn().mockResolvedValue({
				templates: [buildTemplateSummary({ friendlyName: "welcome_message" })],
			}),
			createTemplate: vi.fn().mockImplementation(async (params) => {
				createdNames.push(params.input.friendlyName);
				return {
					template: buildTemplate({ friendlyName: params.input.friendlyName }),
					warnings: [],
					submittedForApproval: true,
					autoSubmitError: undefined,
				};
			}),
		});

		const report = await runBulkTemplateUpload(
			{
				inputFile: "/workspace/input.json",
				format: "json",
				dryRun: false,
			},
			{
				templateUseCases,
				readFileUtf8: vi.fn().mockResolvedValue(
					JSON.stringify([
						{
							friendlyName: "welcome_message",
							language: "en",
							category: "UTILITY",
							body: "Hello {{1}}",
						},
						{
							friendlyName: "welcome_message_v2",
							language: "en",
							category: "UTILITY",
							body: "Hello {{1}}",
						},
					]),
				),
			},
		);

		expect(createdNames).toEqual(["welcome_message_v2", "welcome_message_v3"]);
		expect(report.summary.renamed).toBe(2);
		expect(report.results[0]?.warnings[0]).toContain("renamed");
	});

	it("retries warnings-only validation rows without auto submit", async () => {
		const warningIssues: ValidationIssue[] = [
			{
				severity: "warning",
				code: "VARIABLE_RATIO_HIGH",
				message: "Variable ratio warning",
				field: "body",
			},
		];
		const templateUseCases = buildTemplateUseCases({
			createTemplate: vi
				.fn()
				.mockRejectedValueOnce(new TemplateValidationError(warningIssues))
				.mockResolvedValueOnce({
					template: buildTemplate(),
					warnings: warningIssues,
					submittedForApproval: false,
					autoSubmitError: undefined,
				}),
		});

		const report = await runBulkTemplateUpload(
			{
				inputFile: "/workspace/input.json",
				format: "json",
				dryRun: false,
			},
			{
				templateUseCases,
				readFileUtf8: vi.fn().mockResolvedValue(
					JSON.stringify([
						{
							friendlyName: "warning_template",
							language: "en",
							category: "UTILITY",
							body: "{{1}} hi",
						},
					]),
				),
			},
		);

		expect(templateUseCases.createTemplate).toHaveBeenCalledTimes(2);
		expect(report.summary.createdNotSubmitted).toBe(1);
		expect(report.results[0]?.status).toBe("created_not_submitted");
		expect(report.results[0]?.submittedForApproval).toBe(false);
	});

	it("marks blocking validation errors as failed", async () => {
		const blockingIssues: ValidationIssue[] = [
			{
				severity: "error",
				code: "TEMPLATE_NAME_INVALID_CHARS",
				message: "invalid name",
				field: "friendlyName",
			},
		];
		const templateUseCases = buildTemplateUseCases({
			createTemplate: vi
				.fn()
				.mockRejectedValue(new TemplateValidationError(blockingIssues)),
		});

		const report = await runBulkTemplateUpload(
			{
				inputFile: "/workspace/input.json",
				format: "json",
				dryRun: false,
			},
			{
				templateUseCases,
				readFileUtf8: vi.fn().mockResolvedValue(
					JSON.stringify([
						{
							friendlyName: "Invalid Name",
							language: "en",
							category: "UTILITY",
							body: "Hello {{1}}",
						},
					]),
				),
			},
		);

		expect(report.summary.failed).toBe(1);
		expect(report.results[0]?.status).toBe("failed");
	});

	it("continues after one failing row", async () => {
		const templateUseCases = buildTemplateUseCases({
			createTemplate: vi
				.fn()
				.mockRejectedValueOnce(new ValidationError("first failed"))
				.mockResolvedValueOnce({
					template: buildTemplate({
						sid: parseContentSid("HXbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"),
					}),
					warnings: [],
					submittedForApproval: true,
					autoSubmitError: undefined,
				}),
		});

		const report = await runBulkTemplateUpload(
			{
				inputFile: "/workspace/input.json",
				format: "json",
				dryRun: false,
			},
			{
				templateUseCases,
				readFileUtf8: vi.fn().mockResolvedValue(
					JSON.stringify([
						{
							friendlyName: "one",
							language: "en",
							category: "UTILITY",
							body: "Hello {{1}}",
						},
						{
							friendlyName: "two",
							language: "en",
							category: "UTILITY",
							body: "Hello {{1}}",
						},
					]),
				),
			},
		);

		expect(report.results).toHaveLength(2);
		expect(report.results[0]?.status).toBe("failed");
		expect(report.results[1]?.status).toBe("created_submitted");
		expect(report.summary.failed).toBe(1);
		expect(report.summary.createdSubmitted).toBe(1);
	});

	it("does not reserve names when row fails variable normalization", async () => {
		const createdNames: string[] = [];
		const templateUseCases = buildTemplateUseCases({
			createTemplate: vi.fn().mockImplementation(async (params) => {
				createdNames.push(params.input.friendlyName);
				return {
					template: buildTemplate({ friendlyName: params.input.friendlyName }),
					warnings: [],
					submittedForApproval: true,
					autoSubmitError: undefined,
				};
			}),
		});

		const report = await runBulkTemplateUpload(
			{
				inputFile: "/workspace/input.json",
				format: "json",
				dryRun: false,
			},
			{
				templateUseCases,
				readFileUtf8: vi.fn().mockResolvedValue(
					JSON.stringify([
						{
							friendlyName: "repeat_name",
							language: "en",
							category: "UTILITY",
							body: "Hi {{customer_name}} {{1}}",
						},
						{
							friendlyName: "repeat_name",
							language: "en",
							category: "UTILITY",
							body: "Hello {{1}}",
						},
					]),
				),
			},
		);

		expect(report.results[0]?.status).toBe("failed");
		expect(report.results[1]?.status).toBe("created_submitted");
		expect(report.results[1]?.finalFriendlyName).toBe("repeat_name");
		expect(report.results[1]?.renamed).toBe(false);
		expect(report.summary.renamed).toBe(0);
		expect(createdNames).toEqual(["repeat_name"]);
	});

	it("releases reserved names when create fails so later rows can reuse original name", async () => {
		const createdNames: string[] = [];
		const templateUseCases = buildTemplateUseCases({
			createTemplate: vi
				.fn()
				.mockImplementationOnce(async (params) => {
					createdNames.push(params.input.friendlyName);
					throw new ValidationError("temporary create failure");
				})
				.mockImplementationOnce(async (params) => {
					createdNames.push(params.input.friendlyName);
					return {
						template: buildTemplate({
							friendlyName: params.input.friendlyName,
						}),
						warnings: [],
						submittedForApproval: true,
						autoSubmitError: undefined,
					};
				}),
		});

		const report = await runBulkTemplateUpload(
			{
				inputFile: "/workspace/input.json",
				format: "json",
				dryRun: false,
			},
			{
				templateUseCases,
				readFileUtf8: vi.fn().mockResolvedValue(
					JSON.stringify([
						{
							friendlyName: "recover_name",
							language: "en",
							category: "UTILITY",
							body: "Hello {{1}}",
						},
						{
							friendlyName: "recover_name",
							language: "en",
							category: "UTILITY",
							body: "Hi {{1}}",
						},
					]),
				),
			},
		);

		expect(createdNames).toEqual(["recover_name", "recover_name"]);
		expect(report.results[0]?.status).toBe("failed");
		expect(report.results[1]?.status).toBe("created_submitted");
		expect(report.results[1]?.finalFriendlyName).toBe("recover_name");
		expect(report.results[1]?.renamed).toBe(false);
		expect(report.summary.renamed).toBe(0);
	});

	it("validates in dry-run mode without creating templates", async () => {
		const templateUseCases = buildTemplateUseCases();

		const report = await runBulkTemplateUpload(
			{
				inputFile: "/workspace/input.json",
				format: "json",
				dryRun: true,
			},
			{
				templateUseCases,
				readFileUtf8: vi.fn().mockResolvedValue(
					JSON.stringify([
						{
							friendlyName: "dry_run_template",
							language: "en",
							category: "UTILITY",
							body: "Hello {{customer_name}}, your code is ready.",
						},
					]),
				),
			},
		);

		expect(report.summary.dryRun).toBe(1);
		expect(report.results[0]?.status).toBe("dry_run");
		expect(templateUseCases.createTemplate).not.toHaveBeenCalled();
	});

	it("returns report shape with expected metadata", async () => {
		const templateUseCases = buildTemplateUseCases();
		const report = await runBulkTemplateUpload(
			{
				inputFile: "/workspace/input.json",
				format: "json",
				dryRun: false,
			},
			{
				templateUseCases,
				readFileUtf8: vi.fn().mockResolvedValue("[]"),
			},
		);

		expect(report).toEqual(
			expect.objectContaining({
				inputFile: "/workspace/input.json",
				inputFormat: "json",
				dryRun: false,
				summary: expect.objectContaining({
					total: 0,
					failed: 0,
				}),
				results: [],
			}),
		);
		expect(typeof report.startedAt).toBe("string");
		expect(typeof report.completedAt).toBe("string");
	});
});
