import { ensureNonEmptyId, IdValidationError } from "@/modules/kernel/domain";

declare const TwilioDebuggerEventIdBrand: unique symbol;
declare const TwilioSidBrand: unique symbol;
declare const ResourceSidBrand: unique symbol;
declare const UrlStringBrand: unique symbol;

export type TwilioDebuggerEventId = string & {
	readonly [TwilioDebuggerEventIdBrand]: typeof TwilioDebuggerEventIdBrand;
};

export type TwilioSid = string & {
	readonly [TwilioSidBrand]: typeof TwilioSidBrand;
};

export type ResourceSid = string & {
	readonly [ResourceSidBrand]: typeof ResourceSidBrand;
};

export type UrlString = string & {
	readonly [UrlStringBrand]: typeof UrlStringBrand;
};

export function asTwilioDebuggerEventId(id: string): TwilioDebuggerEventId {
	ensureNonEmptyId(id, "TwilioDebuggerEventId");
	return id as TwilioDebuggerEventId;
}

export function asTwilioSid(id: string): TwilioSid {
	ensureNonEmptyId(id, "TwilioSid");
	return id as TwilioSid;
}

export function asResourceSid(id: string): ResourceSid {
	ensureNonEmptyId(id, "ResourceSid");
	return id as ResourceSid;
}

export function asUrlString(url: string): UrlString {
	ensureNonEmptyId(url, "UrlString");
	if (!URL.canParse(url)) {
		throw new IdValidationError(
			"UrlString",
			url,
			"UrlString must be a valid URL",
		);
	}
	return url as UrlString;
}
