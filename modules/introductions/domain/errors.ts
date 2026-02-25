import { AppError } from "@/modules/kernel/domain";

export class IntroductionRequestNotFoundError extends AppError {
	constructor() {
		super({
			code: "introductions.request_not_found",
			message: "Introduction request not found.",
			category: "not_found",
		});
		this.name = "IntroductionRequestNotFoundError";
	}
}

export class IntroductionCandidateNotFoundError extends AppError {
	constructor() {
		super({
			code: "introductions.candidate_not_found",
			message: "Introduction candidate not found.",
			category: "not_found",
		});
		this.name = "IntroductionCandidateNotFoundError";
	}
}

export class IntroductionAlreadyExistsError extends AppError {
	readonly introducedAtIso: string;

	constructor(introducedAtIso: string) {
		super({
			code: "introductions.already_exists",
			message: "These users were already introduced.",
			category: "conflict",
			details: { introducedAt: introducedAtIso },
		});
		this.name = "IntroductionAlreadyExistsError";
		this.introducedAtIso = introducedAtIso;
	}
}

export class IntroductionMessageTooShortError extends AppError {
	readonly minChars: number;

	constructor(minChars: number) {
		super({
			code: "introductions.message_too_short",
			message: `Introduction message must be at least ${minChars} characters.`,
			category: "bad_request",
			details: { minChars },
		});
		this.name = "IntroductionMessageTooShortError";
		this.minChars = minChars;
	}
}

export class IntroductionInvalidPairError extends AppError {
	constructor() {
		super({
			code: "introductions.invalid_pair",
			message: "Cannot introduce a user to themselves.",
			category: "bad_request",
		});
		this.name = "IntroductionInvalidPairError";
	}
}
