"use server";

import type { ModelMessage } from "ai";
import { getExternalUserUseCases } from "@/app/composition/external-users";
import { getOnboardingSimulationUseCases } from "@/app/composition/onboarding-simulation";
import { PERMISSION_KEYS } from "@/modules/admin";
import { ValidationError } from "@/modules/kernel/domain";
import type { SimulationTurnResult } from "@/modules/onboarding-simulation";
import { simulationTurnInputSchema } from "@/modules/onboarding-simulation";
import { asExternalRef } from "@/modules/users/domain/external-service";
import { type ActionResult, withAdminAction } from "../auth-utils";
import { invitesActionLogger } from "./logger";

export async function runOnboardingSimulationTurn(input: {
	target: {
		name: string;
		email: string;
		externalRef: string;
		externalSource: string;
	};
	transcript: Array<{ role: "user" | "assistant"; content: string }>;
	enrichedFields?: Record<string, string>;
}): Promise<
	ActionResult<{
		result: SimulationTurnResult;
		enrichedFields: Record<string, string> | undefined;
	}>
> {
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.INVITES_WRITE,
			fallbackError: "Failed to run onboarding simulation",
		},
		async (session) => {
			const parsed = simulationTurnInputSchema.safeParse(input);
			if (!parsed.success) {
				throw ValidationError.fromZodError(
					parsed.error,
					"Invalid simulation input",
				);
			}

			let enrichedFields = input.enrichedFields;
			if (enrichedFields === undefined && input.transcript.length <= 1) {
				try {
					const externalUserUseCases = getExternalUserUseCases();
					const profile = await externalUserUseCases.getEnrichedProfile({
						externalRef: asExternalRef(parsed.data.target.externalRef),
					});
					enrichedFields = profile ?? undefined;
				} catch {
					// Non-fatal: proceed without enrichment
				}
			}

			invitesActionLogger.info({
				event: "admin.onboarding_simulation.turn.started",
				details: {
					adminUserId: session.userId,
					targetRef: parsed.data.target.externalRef,
					transcriptLength: parsed.data.transcript.length,
				},
			});

			const transcript: ModelMessage[] = parsed.data.transcript.map((msg) =>
				msg.role === "user"
					? { role: "user" as const, content: msg.content }
					: { role: "assistant" as const, content: msg.content },
			);

			const simulationUseCases = getOnboardingSimulationUseCases();
			const result = await simulationUseCases.runSimulationTurn({
				adminUserId: session.userId,
				target: parsed.data.target,
				enrichedFields,
				transcript,
			});

			return { result, enrichedFields };
		},
	);
}
