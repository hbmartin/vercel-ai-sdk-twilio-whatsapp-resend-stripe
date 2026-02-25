import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
	ActionResult,
	WithAdminActionOptions,
} from "@/app/admin/actions/auth-utils";
import { createDemoIntroductionRequestAction } from "@/app/admin/actions/introductions/create-demo-introduction-request";
import type {
	RequestIntroductionParams,
	RequestIntroductionResult,
} from "@/modules/introductions";
import { isAppError } from "@/modules/kernel/domain";

interface CreateDemoIntroductionRequestActionData {
	requestId: string;
}

type WithAdminActionCallback =
	() => Promise<CreateDemoIntroductionRequestActionData>;

type WithAdminActionMock = (
	options: WithAdminActionOptions,
	action: WithAdminActionCallback,
) => Promise<ActionResult<CreateDemoIntroductionRequestActionData>>;

type RequestIntroductionMock = (
	params: RequestIntroductionParams,
) => Promise<RequestIntroductionResult>;

const mockRequestIntroduction = vi.fn<RequestIntroductionMock>();
const mockWithAdminAction = vi.fn<WithAdminActionMock>();

vi.mock("@/app/admin/actions/auth-utils", () => ({
	withAdminAction: (
		options: WithAdminActionOptions,
		action: WithAdminActionCallback,
	) => mockWithAdminAction(options, action),
}));

vi.mock("@/app/admin/actions/introductions/resolve-use-cases", () => ({
	resolveIntroductionsUseCases: () => ({
		useCases: {
			requestIntroduction: mockRequestIntroduction,
		},
	}),
}));

describe("createDemoIntroductionRequestAction", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockWithAdminAction.mockImplementation(async (_options, action) => {
			try {
				const result = await action();
				return { success: true, ...result };
			} catch (error) {
				if (isAppError(error)) {
					return {
						success: false,
						error: error.message,
						code: error.code,
					};
				}
				throw error;
			}
		});
	});

	it("returns request id for submitted outcome", async () => {
		mockRequestIntroduction.mockResolvedValue({
			outcome: "submitted",
			requestId: "req_123",
		});

		const result = await createDemoIntroductionRequestAction({
			requesterUserId: "user_1",
			messageText: "Looking for intros",
		});

		expect(result).toEqual({ success: true, requestId: "req_123" });
	});

	it("returns validation error when request limit is reached", async () => {
		mockRequestIntroduction.mockResolvedValue({
			outcome: "limit_reached",
			limit: 3,
		});

		const result = await createDemoIntroductionRequestAction({
			requesterUserId: "user_1",
			messageText: "Looking for intros",
		});

		expect(result).toEqual({
			success: false,
			error:
				"Open request limit reached (3). Please resolve existing requests before creating another.",
			code: "bad_request:validation",
		});
	});
});
