import {
	type DemoIntroductionsBundle,
	getDemoIntroductionsBundle,
} from "@/app/composition/demo-introductions";
import { getIntroductionsUseCases } from "@/app/composition/introductions";
import {
	INTRODUCTIONS_ADMIN_DATA_SOURCES,
	type IntroductionsAdminDataSource,
	type IntroductionsUseCases,
	introductionsAdminDataSourceSchema,
} from "@/modules/introductions";

interface LiveResolution {
	mode: "live";
	useCases: IntroductionsUseCases;
}

interface DemoResolution {
	mode: "demo";
	useCases: IntroductionsUseCases;
	bundle: DemoIntroductionsBundle;
}

export type UseCaseResolution = LiveResolution | DemoResolution;

function parseIntroductionsMode(mode?: string): IntroductionsAdminDataSource {
	const result = introductionsAdminDataSourceSchema.safeParse(mode);
	if (result.success) {
		return result.data;
	}
	return INTRODUCTIONS_ADMIN_DATA_SOURCES.live;
}

export function resolveIntroductionsUseCases(mode?: string): UseCaseResolution {
	const parsedMode = parseIntroductionsMode(mode);
	if (parsedMode === INTRODUCTIONS_ADMIN_DATA_SOURCES.demo) {
		const bundle = getDemoIntroductionsBundle();
		return { mode: "demo", useCases: bundle.useCases, bundle };
	}
	return { mode: "live", useCases: getIntroductionsUseCases() };
}
