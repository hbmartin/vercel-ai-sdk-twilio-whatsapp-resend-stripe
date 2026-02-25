export namespace WelcomePageData {
	export interface FetchParams {
		sessionId: string;
	}

	export interface ReadyData {
		userName: string;
		userEmail: string;
		userPhone: string;
		tierName: string;
		tierBenefits: string[];
		renewalDate: string | null;
		trialEndDate: string | null;
		receiptUrl: string | null;
		whatsappQrImageUrl: string | undefined;
		whatsappUrl: string | undefined;
	}

	export interface ReadyResult {
		status: "ready";
		data: ReadyData;
	}

	export interface ProcessingResult {
		status: "processing";
	}
	export type ErrorType =
		| "session_not_found"
		| "subscription_failed"
		| "unknown";

	export interface ErrorResult {
		status: "error";
		errorType: ErrorType;
		errorMessage: string;
	}

	export interface NotFoundResult {
		status: "not_found";
	}

	export interface NotConfiguredResult {
		status: "not_configured";
	}

	export interface LoadingResult {
		status: "loading";
	}

	export type ServerResult =
		| ReadyResult
		| ProcessingResult
		| ErrorResult
		| NotFoundResult
		| NotConfiguredResult;

	export type ClientResult = ServerResult | LoadingResult;

	export type ClientResultStatus = ClientResult["status"];
}
