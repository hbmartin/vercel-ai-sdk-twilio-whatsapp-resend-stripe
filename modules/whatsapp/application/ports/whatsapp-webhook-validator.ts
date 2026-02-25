export interface WhatsAppWebhookSignatureValidator {
	assertConfigured?: () => void;
	validateSignature: (params: {
		signature: string;
		url: string;
		params: Record<string, string>;
	}) => boolean;
}
