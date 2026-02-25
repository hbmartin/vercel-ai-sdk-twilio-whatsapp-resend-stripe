import { IdValidationError } from "@/modules/kernel/domain";

declare const IntroductionRequestIdBrand: unique symbol;
declare const IntroductionIdBrand: unique symbol;

export type IntroductionRequestId = string & {
	readonly [IntroductionRequestIdBrand]: typeof IntroductionRequestIdBrand;
};

export type IntroductionId = string & {
	readonly [IntroductionIdBrand]: typeof IntroductionIdBrand;
};

function assertNonEmptyId(id: string, typeName: string): void {
	if (!id || id.trim().length === 0) {
		throw new IdValidationError(
			typeName,
			id,
			`${typeName} must be a non-empty string`,
		);
	}
}

export function asIntroductionRequestId(id: string): IntroductionRequestId {
	assertNonEmptyId(id, "IntroductionRequestId");
	return id as IntroductionRequestId;
}

export function asIntroductionId(id: string): IntroductionId {
	assertNonEmptyId(id, "IntroductionId");
	return id as IntroductionId;
}
