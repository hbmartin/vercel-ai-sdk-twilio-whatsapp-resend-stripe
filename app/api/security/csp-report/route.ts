import { z } from "zod";
import { createLogger } from "@/modules/kernel/observability";
import { handleHttpErrors } from "@/modules/kernel/transport/http-error-handler";

const logger = createLogger("security-csp-report-route");

const cspViolationBodySchema = z.object({
	blockedURL: z.string().optional(),
	documentURL: z.string().optional(),
	effectiveDirective: z.string().optional(),
	violatedDirective: z.string().optional(),
	originalPolicy: z.string().optional(),
});

const reportingApiSchema = z.array(
	z.object({
		type: z.string(),
		body: cspViolationBodySchema.optional(),
	}),
);

function parseJsonPayload(bodyText: string): unknown | undefined {
	try {
		return JSON.parse(bodyText);
	} catch {
		return;
	}
}

function extractCspReports(
	parsedBody: unknown,
): readonly z.infer<typeof cspViolationBodySchema>[] {
	const result = reportingApiSchema.safeParse(parsedBody);
	if (!result.success) {
		return [];
	}

	return result.data
		.filter(
			(
				entry,
			): entry is typeof entry & {
				body: z.infer<typeof cspViolationBodySchema>;
			} => entry.type === "csp-violation" && entry.body !== undefined,
		)
		.map((entry) => entry.body);
}

function logCspReports(
	reports: readonly z.infer<typeof cspViolationBodySchema>[],
): void {
	for (const report of reports) {
		logger.warn({
			event: "security.csp_report.received",
			details: {
				blockedUrl: report.blockedURL,
				documentUrl: report.documentURL,
				effectiveDirective: report.effectiveDirective,
				violatedDirective: report.violatedDirective,
			},
		});
	}
}

export function POST(request: Request): Promise<Response> {
	return handleHttpErrors(async () => {
		const bodyText = await request.text();
		if (!bodyText) {
			return new Response(null, { status: 204 });
		}

		const parsedBody = parseJsonPayload(bodyText);
		if (parsedBody === undefined) {
			return new Response(null, { status: 204 });
		}

		const reports = extractCspReports(parsedBody);
		logCspReports(reports);

		return new Response(null, { status: 204 });
	});
}
