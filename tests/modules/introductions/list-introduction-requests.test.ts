import { describe, expect, it, vi } from "vitest";
import type { IntroductionRequestRepository } from "@/modules/introductions/application/ports/introduction-request-repository";
import { createListIntroductionRequests } from "@/modules/introductions/application/use-cases/list-introduction-requests";
import { asIntroductionRequestId } from "@/modules/introductions/domain";
import { asUserId } from "@/modules/kernel/domain";

function buildRepository(
	overrides: Partial<IntroductionRequestRepository> = {},
): IntroductionRequestRepository {
	return {
		create: vi.fn(),
		countOpenRequestsByRequester: vi.fn(),
		list: vi.fn().mockResolvedValue([]),
		getDetail: vi.fn(),
		...overrides,
	};
}

describe("createListIntroductionRequests", () => {
	it("delegates to repository with openOnly flag", async () => {
		const repo = buildRepository();
		const list = createListIntroductionRequests({
			introductionRequestRepository: repo,
		});

		await list({ openOnly: true });

		expect(repo.list).toHaveBeenCalledWith({ openOnly: true });
	});

	it("passes openOnly false when listing all requests", async () => {
		const repo = buildRepository();
		const list = createListIntroductionRequests({
			introductionRequestRepository: repo,
		});

		await list({ openOnly: false });

		expect(repo.list).toHaveBeenCalledWith({ openOnly: false });
	});

	it("returns the list items from the repository", async () => {
		const items = [
			{
				id: asIntroductionRequestId("req-1"),
				requesterUserId: asUserId("00000000-0000-0000-0000-000000000001"),
				requesterName: "Alice",
				requestSummary: "Looking for a designer",
				introsMade: 1,
				createdAt: new Date("2026-01-01T00:00:00.000Z"),
			},
			{
				id: asIntroductionRequestId("req-2"),
				requesterUserId: asUserId("00000000-0000-0000-0000-000000000002"),
				requesterName: "Bob",
				requestSummary: "Looking for an engineer",
				introsMade: 0,
				createdAt: new Date("2026-01-02T00:00:00.000Z"),
			},
		];
		const repo = buildRepository({
			list: vi.fn().mockResolvedValue(items),
		});
		const list = createListIntroductionRequests({
			introductionRequestRepository: repo,
		});

		const result = await list({ openOnly: false });

		expect(result).toEqual(items);
	});

	it("returns empty array when no requests exist", async () => {
		const repo = buildRepository();
		const list = createListIntroductionRequests({
			introductionRequestRepository: repo,
		});

		const result = await list({ openOnly: true });

		expect(result).toEqual([]);
	});
});
