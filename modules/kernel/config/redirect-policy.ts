export interface RedirectPolicy {
	allowedExternalHosts: readonly string[];
}

export type RedirectValidationResult =
	| {
			ok: true;
			url: string;
	  }
	| {
			ok: false;
			reason: "untrusted_destination";
	  };

const STRIPE_REDIRECT_HOSTS = ["checkout.stripe.com"] as const;

export const defaultRedirectPolicy: RedirectPolicy = {
	allowedExternalHosts: STRIPE_REDIRECT_HOSTS,
};

export function validateExternalRedirectDestination(params: {
	destinationUrl: string;
	policy?: RedirectPolicy | undefined;
}): RedirectValidationResult {
	const policy = params.policy ?? defaultRedirectPolicy;

	let parsedUrl: URL;
	try {
		parsedUrl = new URL(params.destinationUrl);
	} catch {
		return { ok: false, reason: "untrusted_destination" };
	}

	if (parsedUrl.protocol !== "https:") {
		return { ok: false, reason: "untrusted_destination" };
	}

	const isTrustedHost = policy.allowedExternalHosts.includes(
		parsedUrl.hostname,
	);
	if (!isTrustedHost) {
		return { ok: false, reason: "untrusted_destination" };
	}

	return { ok: true, url: parsedUrl.toString() };
}
