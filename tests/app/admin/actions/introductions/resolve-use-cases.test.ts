import { describe, expect, it, vi } from "vitest";
import { resolveIntroductionsUseCases } from "@/app/admin/actions/introductions/resolve-use-cases";
import { INTRODUCTIONS_ADMIN_DATA_SOURCES } from "@/modules/introductions";

const mockLiveUseCases = {
	listIntroductionRequests: vi.fn(),
} as const;

const mockDemoBundle = {
	useCases: {
		listIntroductionRequests: vi.fn(),
	},
	previewEmailGateway: {
		getLastPreview: vi.fn(),
	},
} as const;

vi.mock("@/app/composition/introductions", () => ({
	getIntroductionsUseCases: () => mockLiveUseCases,
}));

vi.mock("@/app/composition/demo-introductions", () => ({
	getDemoIntroductionsBundle: () => mockDemoBundle,
}));

describe("resolveIntroductionsUseCases", () => {
	it("returns demo bundle when demo data source is requested", () => {
		const result = resolveIntroductionsUseCases(
			INTRODUCTIONS_ADMIN_DATA_SOURCES.demo,
		);

		expect(result).toMatchObject({
			mode: INTRODUCTIONS_ADMIN_DATA_SOURCES.demo,
			useCases: mockDemoBundle.useCases,
			bundle: mockDemoBundle,
		});
	});

	it("returns live use cases when mode is not provided", () => {
		const result = resolveIntroductionsUseCases();

		expect(result.mode).toBe("live");
		expect(result.useCases).toBe(mockLiveUseCases);
	});

	it("returns live use cases when live data source is requested", () => {
		const result = resolveIntroductionsUseCases(
			INTRODUCTIONS_ADMIN_DATA_SOURCES.live,
		);

		expect(result.mode).toBe("live");
		expect(result.useCases).toBe(mockLiveUseCases);
	});

	it("falls back to live data source when mode is invalid", () => {
		const result = resolveIntroductionsUseCases("invalid-mode");

		expect(result.mode).toBe("live");
		expect(result.useCases).toBe(mockLiveUseCases);
	});
});
