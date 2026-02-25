import type { ContentAndApprovalsInstance } from "twilio/lib/rest/content/v2/contentAndApprovals";
import type { z } from "zod";
import { parseOptional } from "@/modules/kernel";
import type { TemplateApprovalStatus } from "../../../domain";
import { ApprovalRequestsSchema, WhatsAppApprovalInfoSchema } from "./schemas";

/**
 * Maps WhatsApp approval status strings to our domain type.
 */
const APPROVAL_STATUS_MAP: Record<string, TemplateApprovalStatus | undefined> =
	{
		unsubmitted: "draft",
		pending: "pending",
		approved: "approved",
		rejected: "rejected",
		paused: "paused",
		disabled: "disabled",
	};

export function mapApprovalStatus(
	twilioStatus: string | undefined,
): TemplateApprovalStatus {
	if (!twilioStatus) {
		return "draft";
	}
	return APPROVAL_STATUS_MAP[twilioStatus.toLowerCase()] ?? "draft";
}

/**
 * Maps WhatsApp category string to our domain type.
 * Returns undefined for unrecognized categories.
 */
export function mapWhatsappCategory(
	category: string | undefined,
): "UTILITY" | "MARKETING" | undefined {
	if (category === "UTILITY" || category === "MARKETING") {
		return category;
	}
	return;
}

/** Inferred type from WhatsApp approval info schema */
export type WhatsAppApprovalInfo = z.infer<typeof WhatsAppApprovalInfoSchema>;

/**
 * Parses WhatsApp approval info from an unknown object.
 */
export function parseWhatsAppApprovalInfo(
	value: unknown,
): WhatsAppApprovalInfo | undefined {
	return parseOptional(WhatsAppApprovalInfoSchema, value);
}

/**
 * Extracts WhatsApp approval info from v2 ContentAndApprovalsInstance.
 * The SDK types approvalRequests as Record<string, object>.
 */
export function extractApprovalFromV2(
	instance: ContentAndApprovalsInstance,
): WhatsAppApprovalInfo | undefined {
	const parsed = ApprovalRequestsSchema.safeParse(instance.approvalRequests);
	return parsed.success ? parsed.data.whatsapp : undefined;
}
