import { z } from "zod";
import { isProductionEnvironment } from "@/modules/kernel/config/environment";

const HTTPS_PROTOCOL = "https:";

function isHttpsUrl(url: string): boolean {
	try {
		return new URL(url).protocol === HTTPS_PROTOCOL;
	} catch {
		return false;
	}
}

export function createProductionHttpsUrlSchema(params: {
	envVarName: string;
}): z.ZodType<string> {
	return z
		.string()
		.trim()
		.url()
		.refine((urlValue) => !isProductionEnvironment || isHttpsUrl(urlValue), {
			message: `${params.envVarName} must use https:// in production.`,
		});
}
