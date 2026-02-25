export interface FetchMediaParams {
	url: string;
	contentType: string;
}

export interface FetchMediaResult {
	blob: Blob;
	contentType: string;
	filename: string;
}

export interface TwilioMediaFetcher {
	fetchMedia: (params: FetchMediaParams) => Promise<FetchMediaResult>;
}
