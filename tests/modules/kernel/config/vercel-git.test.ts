import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("modules/kernel/config/vercel-git", () => {
	beforeEach(() => {
		vi.resetModules();
	});

	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it("returns branch and commit message when present", async () => {
		process.env.VERCEL_GIT_COMMIT_REF = "main";
		process.env.VERCEL_GIT_COMMIT_MESSAGE = "Ship it";

		const { getVercelGitInfo } = await import(
			"@/modules/kernel/config/vercel-git"
		);
		const info = getVercelGitInfo();

		expect(info.branch).toBe("main");
		expect(info.commitMessage).toBe("Ship it");
	});

	it("returns nulls when Vercel git metadata is missing", async () => {
		delete process.env.VERCEL_GIT_COMMIT_REF;
		delete process.env.VERCEL_GIT_COMMIT_MESSAGE;

		const { getVercelGitInfo } = await import(
			"@/modules/kernel/config/vercel-git"
		);
		const info = getVercelGitInfo();

		expect(info.branch).toBeNull();
		expect(info.commitMessage).toBeNull();
	});
});
