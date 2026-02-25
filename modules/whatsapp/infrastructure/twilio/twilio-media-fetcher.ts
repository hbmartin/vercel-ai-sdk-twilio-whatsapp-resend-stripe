import { createLogger } from "@/modules/kernel/observability";
import type {
	FetchMediaParams,
	FetchMediaResult,
	TwilioMediaFetcher,
} from "../../application/ports/twilio-media-fetcher";
import { getTwilioConfig, type TwilioConfig } from "../../config";
import { TwilioMediaFetchError } from "./twilio-error-adapter";

const logger = createLogger("whatsapp.twilio-media-fetcher");
const CONTENT_DISPOSITION_FILENAME_REGEX =
	/filename[*]?=(?:UTF-8'')?["']?([^"';\n]+)["']?/i;

function extractFilenameFromContentDisposition(
	contentDisposition: string | null,
): string | undefined {
	if (!contentDisposition) {
		return;
	}

	const filenameMatch =
		CONTENT_DISPOSITION_FILENAME_REGEX.exec(contentDisposition);
	return filenameMatch?.[1];
}

function generateFilename(url: string, contentType: string): string {
	const mimeSubtype = contentType.split("/")[1] ?? "bin";
	const extension = mimeSubtype.split(";")[0]?.trim() ?? "bin";
	const sidPart = url.split("/").at(-1) ?? "media";
	return `${sidPart}.${extension}`;
}

export interface TwilioMediaFetcherDependencies {
	twilioConfig?: TwilioConfig;
}

export function createTwilioMediaFetcher(
	dependencies: TwilioMediaFetcherDependencies = {},
): TwilioMediaFetcher {
	const config = dependencies.twilioConfig ?? getTwilioConfig();

	return {
		async fetchMedia(params: FetchMediaParams): Promise<FetchMediaResult> {
			const { url, contentType: expectedContentType } = params;

			const credentials = Buffer.from(
				`${config.accountSid}:${config.authToken}`,
			).toString("base64");

			logger.info({
				event: "whatsapp.media.fetch_started",
				details: { url },
			});

			let response: Response;
			try {
				response = await fetch(url, {
					headers: {
						Authorization: `Basic ${credentials}`,
					},
				});
			} catch (err) {
				logger.error({
					event: "whatsapp.media.fetch_failed",
					error: String(err),
					details: { url },
				});
				// biome-ignore lint/nursery/useErrorCause: cause passed in params object which forwards to AppError.cause
				throw new TwilioMediaFetchError({
					url,
					cause: err,
				});
			}

			if (!response.ok) {
				logger.error({
					event: "whatsapp.media.fetch_failed",
					error: `Failed to fetch media: ${response.status} ${response.statusText}`,
					details: { url, status: response.status },
				});
				throw new TwilioMediaFetchError({
					url,
					status: response.status,
					statusText: response.statusText,
				});
			}

			const blob = await response.blob();
			const responseContentType =
				response.headers.get("content-type") ?? expectedContentType;
			const contentDisposition = response.headers.get("content-disposition");

			const filename =
				extractFilenameFromContentDisposition(contentDisposition) ??
				generateFilename(url, responseContentType);

			logger.info({
				event: "whatsapp.media.fetch_completed",
				details: {
					url,
					filename,
					contentType: responseContentType,
					size: blob.size,
				},
			});

			return {
				blob,
				contentType: responseContentType,
				filename,
			};
		},
	};
}
