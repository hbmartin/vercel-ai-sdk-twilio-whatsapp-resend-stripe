import { headers } from "next/headers";
import Script from "next/script";
import { connection } from "next/server";
import { ThemeProvider } from "next-themes";
import { Toaster } from "sonner";

const NONCE_HEADER = "x-nonce";

export async function RootLayoutShell({
	children,
}: {
	children: React.ReactNode;
}) {
	// Ensure request-time rendering so a fresh nonce exists for every request.
	await connection();
	const nonce = (await headers()).get(NONCE_HEADER) ?? undefined;

	return (
		<>
			<Script
				id="theme-color-script"
				nonce={nonce}
				src="/theme-color.js"
				strategy="beforeInteractive"
			/>
			<ThemeProvider
				attribute="class"
				defaultTheme="dark"
				disableTransitionOnChange
				enableSystem={false}
				nonce={nonce}
			>
				<Toaster position="top-center" />
				{children}
			</ThemeProvider>
		</>
	);
}
