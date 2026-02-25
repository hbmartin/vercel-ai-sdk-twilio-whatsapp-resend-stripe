/**
 * Shared branding configuration for both client and server.
 * Uses NEXT_PUBLIC_ env vars which are available in both environments.
 */

import { z } from "zod";
import { createProductionHttpsUrlSchema } from "@/modules/kernel/config/https-url-schema";

const brandHomepageUrlSchema = createProductionHttpsUrlSchema({
	envVarName: "NEXT_PUBLIC_BRAND_HOMEPAGE_URL",
}).optional();
const brandNameSchema = z.string().trim().min(1).optional();

const parsedBrandHomepageUrl = brandHomepageUrlSchema.safeParse(
	process.env["NEXT_PUBLIC_BRAND_HOMEPAGE_URL"] || undefined,
);

export const brandHomepageUrl: string | undefined =
	parsedBrandHomepageUrl.success ? parsedBrandHomepageUrl.data : undefined;

const parsedBrandName = brandNameSchema.safeParse(
	process.env["NEXT_PUBLIC_BRAND_NAME"] || undefined,
);

export const brandName: string | undefined = parsedBrandName.success
	? parsedBrandName.data
	: undefined;
