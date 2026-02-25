import { z } from "zod";

export const INTRODUCTIONS_ADMIN_DATA_SOURCES = {
	live: "live",
	demo: "demo",
} as const;

export const introductionsAdminDataSourceSchema = z.enum([
	INTRODUCTIONS_ADMIN_DATA_SOURCES.live,
	INTRODUCTIONS_ADMIN_DATA_SOURCES.demo,
]);

export type IntroductionsAdminDataSource = z.infer<
	typeof introductionsAdminDataSourceSchema
>;

export function resolveIntroductionsAdminDataSource(params: {
	demoMode?: boolean | undefined;
}): IntroductionsAdminDataSource {
	if (params.demoMode === true) {
		return INTRODUCTIONS_ADMIN_DATA_SOURCES.demo;
	}
	return INTRODUCTIONS_ADMIN_DATA_SOURCES.live;
}
