import { z } from "zod";
import {
	INTRODUCTIONS_ADMIN_DATA_SOURCES,
	type IntroductionsAdminDataSource,
	introductionsAdminDataSourceSchema,
} from "@/modules/introductions";

const legacyDemoFlagSchema = z.enum(["0", "1"]);

export interface IntroductionsSearchParams {
	mode?: string;
	demo?: string;
}

export function resolveSearchDataSource(
	params: IntroductionsSearchParams,
): IntroductionsAdminDataSource {
	const parsedMode = introductionsAdminDataSourceSchema.safeParse(params.mode);
	if (parsedMode.success) {
		return parsedMode.data;
	}

	const parsedDemoFlag = legacyDemoFlagSchema.safeParse(params.demo);
	if (parsedDemoFlag.success && parsedDemoFlag.data === "1") {
		return INTRODUCTIONS_ADMIN_DATA_SOURCES.demo;
	}

	return INTRODUCTIONS_ADMIN_DATA_SOURCES.live;
}
