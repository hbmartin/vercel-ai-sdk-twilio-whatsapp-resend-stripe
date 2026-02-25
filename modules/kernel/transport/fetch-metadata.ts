import { z } from "zod";
import { CsrfValidationError } from "@/modules/kernel/domain";

const fetchSiteSchema = z.enum([
	"same-origin",
	"same-site",
	"cross-site",
	"none",
]);
const fetchModeSchema = z.enum([
	"cors",
	"navigate",
	"no-cors",
	"same-origin",
	"websocket",
]);
const fetchDestSchema = z.string();

export type FetchSite = z.infer<typeof fetchSiteSchema>;
export type FetchMode = z.infer<typeof fetchModeSchema>;

export interface FetchMetadataPolicy {
	allowedSites: readonly FetchSite[];
	allowedModes: readonly FetchMode[];
	allowedDestinations: readonly string[];
}

export const sendBeaconSameOriginPolicy: FetchMetadataPolicy = {
	allowedSites: ["same-origin"],
	allowedModes: ["no-cors"],
	allowedDestinations: ["empty", ""],
};

export function assertFetchMetadata(params: {
	request: Request;
	policy: FetchMetadataPolicy;
}): void {
	const { request, policy } = params;
	const siteHeader = request.headers.get("sec-fetch-site");
	const modeHeader = request.headers.get("sec-fetch-mode");
	const destHeader = request.headers.get("sec-fetch-dest");

	const parsedSite = fetchSiteSchema.safeParse(siteHeader);
	if (!(parsedSite.success && policy.allowedSites.includes(parsedSite.data))) {
		throw new CsrfValidationError({
			reason: "invalid_fetch_metadata_site",
			secFetchSite: siteHeader,
		});
	}

	const parsedMode = fetchModeSchema.safeParse(modeHeader);
	if (!(parsedMode.success && policy.allowedModes.includes(parsedMode.data))) {
		throw new CsrfValidationError({
			reason: "invalid_fetch_metadata_mode",
			secFetchMode: modeHeader,
		});
	}

	const parsedDest = fetchDestSchema.safeParse(destHeader);
	if (
		!(
			parsedDest.success && policy.allowedDestinations.includes(parsedDest.data)
		)
	) {
		throw new CsrfValidationError({
			reason: "invalid_fetch_metadata_dest",
			secFetchDest: destHeader,
		});
	}
}
