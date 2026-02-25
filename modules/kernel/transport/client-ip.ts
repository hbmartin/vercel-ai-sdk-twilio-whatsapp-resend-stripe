import { z } from "zod";

const ipSchema = z.union([z.ipv4(), z.ipv6()]);

function parseForwardedHeader(value: string): string | undefined {
	const candidate = value.split(",")[0]?.trim();
	if (!candidate) {
		return;
	}
	const parsed = ipSchema.safeParse(candidate);
	return parsed.success ? parsed.data : undefined;
}

function parseIp(value: string): string | undefined {
	const parsed = ipSchema.safeParse(value.trim());
	return parsed.success ? parsed.data : undefined;
}

export function getClientIpFromHeaders(headers: Headers): string | undefined {
	const realIp = headers.get("x-real-ip");
	if (realIp) {
		const parsedRealIp = parseIp(realIp);
		if (parsedRealIp) {
			return parsedRealIp;
		}
	}

	const cloudflareIp = headers.get("cf-connecting-ip");
	if (cloudflareIp) {
		const parsedCloudflare = parseIp(cloudflareIp);
		if (parsedCloudflare) {
			return parsedCloudflare;
		}
	}

	const forwardedFor = headers.get("x-forwarded-for");
	if (!forwardedFor) {
		return;
	}

	return parseForwardedHeader(forwardedFor);
}
