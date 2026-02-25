import type { z } from "zod";
import {
	type EmailActionDeps,
	getEmailActionDeps,
} from "@/app/composition/email";
import type { PermissionKey } from "@/modules/admin";
import { assertAdminAuth } from "../auth-utils";
import { type BaseEmailStatus, mapEmailError } from "./map-email-error";

/**
 * Action state with optional custom status values.
 */
export interface EmailActionState<CustomStatus extends string = never> {
	status: BaseEmailStatus | CustomStatus;
	timestamp?: number;
}

/**
 * Result from an email action handler.
 */
export type EmailActionResult<CustomStatus extends string = never> =
	| { success: true }
	| { success: false; status: CustomStatus };

/**
 * Configuration for withEmailAction HOF.
 */
interface WithEmailActionConfig<
	TSchema extends z.ZodTypeAny,
	CustomStatus extends string = never,
> {
	permissionKey: PermissionKey;
	schema: TSchema;
	formFields: readonly string[];
	handler: (params: {
		data: z.infer<TSchema>;
		deps: EmailActionDeps;
	}) => Promise<EmailActionResult<CustomStatus>>;
}

/**
 * Creates a server action for email operations with standard boilerplate:
 * - Authentication and permission checks
 * - FormData parsing with Zod schema
 * - Error mapping (Zod, email errors)
 * - Timestamp generation
 *
 * @example
 * export const sendTestEmailAction = withEmailAction({
 *   permissionKey: PERMISSION_KEYS.USERS_WRITE,
 *   schema: sendTestEmailSchema,
 *   formFields: ["email"] as const,
 *   handler: async ({ data, deps }) => {
 *     await deps.emailGateway.sendEmail({ to: data.email, ... });
 *     return { success: true };
 *   },
 * });
 */
export function withEmailAction<
	TSchema extends z.ZodTypeAny,
	CustomStatus extends string = never,
>(
	config: WithEmailActionConfig<TSchema, CustomStatus>,
	deps: EmailActionDeps = getEmailActionDeps(),
): (
	prevState: EmailActionState<CustomStatus>,
	formData: FormData,
) => Promise<EmailActionState<CustomStatus>> {
	return async (
		_prevState: EmailActionState<CustomStatus>,
		formData: FormData,
	): Promise<EmailActionState<CustomStatus>> => {
		const authResult = await assertAdminAuth(config.permissionKey);
		if (!authResult.authorized) {
			return { status: "forbidden", timestamp: deps.clock.now().getTime() };
		}

		try {
			const formDataObject = Object.fromEntries(
				config.formFields.map((field) => [field, formData.get(field)]),
			);
			const data = config.schema.parse(formDataObject);

			const result = await config.handler({ data, deps });

			if (result.success) {
				return { status: "success", timestamp: deps.clock.now().getTime() };
			}

			return { status: result.status, timestamp: deps.clock.now().getTime() };
		} catch (error) {
			return {
				status: mapEmailError(error),
				timestamp: deps.clock.now().getTime(),
			};
		}
	};
}
