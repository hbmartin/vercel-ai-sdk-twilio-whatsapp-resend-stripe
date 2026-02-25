import type { Metadata } from "next";
import { Cinzel, Raleway } from "next/font/google";
import { SessionProvider } from "next-auth/react";
import { Suspense } from "react";

import "./globals.css";
import { brandHomepageUrl, brandName } from "@/modules/branding";
import { RootLayoutShell } from "./root-layout-shell";

const SITE_TITLE = brandName ? `${brandName} Agent Admin` : "Agent Admin";
const SITE_DESCRIPTION = brandName
	? `Work with ${brandName} AI Studio to research, build, and ship artifacts faster.`
	: "Work with AI Studio to research, build, and ship artifacts faster.";
const SITE_URL = brandHomepageUrl ?? "http://localhost:3000";

export const metadata: Metadata = {
	metadataBase: new URL(SITE_URL),
	title: SITE_TITLE,
	description: SITE_DESCRIPTION,
};

export const viewport = {
	maximumScale: 1, // Disable auto-zoom on mobile Safari
};

const cinzel = Cinzel({
	subsets: ["latin"],
	display: "swap",
	variable: "--font-cinzel",
});

const raleway = Raleway({
	subsets: ["latin"],
	display: "swap",
	variable: "--font-raleway",
});

export default function RootLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	return (
		<html
			className={`${cinzel.variable} ${raleway.variable}`}
			// `next-themes` injects an extra classname to the body element to avoid
			// visual flicker before hydration. Hence the `suppressHydrationWarning`
			// prop is necessary to avoid the React hydration mismatch warning.
			// https://github.com/pacocoursey/next-themes?tab=readme-ov-file#with-app
			lang="en"
			suppressHydrationWarning
		>
			<body className="antialiased">
				<Suspense fallback={<div className="h-dvh" />}>
					<RootLayoutShell>
						<SessionProvider>{children}</SessionProvider>
					</RootLayoutShell>
				</Suspense>
			</body>
		</html>
	);
}
