import { withSentryConfig } from "@sentry/nextjs";
import type { NextConfig } from "next";
import { withWorkflow } from "workflow/next";
import { nodeEnv } from "./modules/kernel/config/environment";
import {
	buildSecurityHeaders,
	resolveSecurityHeadersPolicyForNodeEnv,
} from "./modules/kernel/transport/security-headers";

const securityHeadersPolicy = resolveSecurityHeadersPolicyForNodeEnv({
	nodeEnv,
});

const globalSecurityHeaders = buildSecurityHeaders({
	policy: securityHeadersPolicy,
	includeCsp: false,
});

const nextConfig: NextConfig = {
	cacheComponents: true,
	// Treat Node.js built-in modules as external to avoid Edge runtime bundling errors
	// node:async_hooks is used by AsyncLocalStorage for request context propagation
	serverExternalPackages: ["node:async_hooks"],
	images: {
		remotePatterns: [
			{
				protocol: "https",
				hostname: "avatar.vercel.sh",
			},
			{
				protocol: "https",
				//https://nextjs.org/docs/messages/next-image-unconfigured-host
				hostname: "*.public.blob.vercel-storage.com",
			},
		],
	},
	headers: async () => [
		{
			source: "/:path*",
			headers: [...globalSecurityHeaders],
		},
	],
};

const sentryOrg = process.env["SENTRY_ORG"];
const sentryProject = process.env["SENTRY_PROJECT"];

const isCI = !!process.env["CI"];
const shouldUseSentry =
	sentryOrg !== undefined &&
	sentryProject !== undefined &&
	isCI &&
	Boolean(process.env["SENTRY_AUTH_TOKEN"]);
const exportedConfig = shouldUseSentry
	? withSentryConfig(nextConfig, {
			// For all available options, see:
			// https://www.npmjs.com/package/@sentry/webpack-plugin#options

			org: sentryOrg,

			project: sentryProject,

			// Only print logs for uploading source maps in CI
			silent: !process.env["CI"],

			// For all available options, see:
			// https://docs.sentry.io/platforms/javascript/guides/nextjs/manual-setup/

			// Upload a larger set of source maps for prettier stack traces (increases build time)
			widenClientFileUpload: true,

			// Uncomment to route browser requests to Sentry through a Next.js rewrite to circumvent ad-blockers.
			// This can increase your server load as well as your hosting bill.
			// Note: Check that the configured route will not match with your Next.js middleware, otherwise reporting of client-
			// side errors will fail.
			// tunnelRoute: "/monitoring",

			webpack: {
				// Enables automatic instrumentation of Vercel Cron Monitors. (Does not yet work with App Router route handlers.)
				// See the following for more information:
				// https://docs.sentry.io/product/crons/
				// https://vercel.com/docs/cron-jobs
				automaticVercelMonitors: true,

				// Tree-shaking options for reducing bundle size
				treeshake: {
					// Automatically tree-shake Sentry logger statements to reduce bundle size
					removeDebugLogging: true,
				},
			},
		})
	: nextConfig;

console.log(
	`[next.config] Using ${shouldUseSentry ? "Sentry config" : "base config"} (CI=${process.env["CI"] ?? "undefined"})`,
);
console.log(
	`[next.config] VERCEL_URL=${process.env["VERCEL_URL"] ?? "undefined"} VERCEL_PROJECT_PRODUCTION_URL=${process.env["VERCEL_PROJECT_PRODUCTION_URL"] ?? "undefined"}`,
);
console.log(
	`[next.config] WHATSAPP_CHAT_MODEL=${process.env["WHATSAPP_CHAT_MODEL"] ?? "undefined (will use default)"}`,
);

export default withWorkflow(exportedConfig);
