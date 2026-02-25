"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

export default function GlobalError({
	error,
	reset,
}: {
	error: Error & { digest?: string };
	reset: () => void;
}) {
	useEffect(() => {
		Sentry.captureException(error);
	}, [error]);

	return (
		<html lang="en">
			<body>
				<div
					style={{
						minHeight: "100vh",
						display: "flex",
						alignItems: "center",
						justifyContent: "center",
						padding: "1rem",
						fontFamily:
							'-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
						backgroundColor: "#fafafa",
					}}
				>
					<div style={{ maxWidth: "28rem", textAlign: "center" }}>
						<div
							style={{
								width: "4rem",
								height: "4rem",
								margin: "0 auto 1.5rem",
								borderRadius: "50%",
								backgroundColor: "#fee2e2",
								display: "flex",
								alignItems: "center",
								justifyContent: "center",
							}}
						>
							<svg
								fill="none"
								height="32"
								stroke="#dc2626"
								strokeLinecap="round"
								strokeLinejoin="round"
								strokeWidth="2"
								viewBox="0 0 24 24"
								width="32"
							>
								<circle cx="12" cy="12" r="10" />
								<line x1="12" x2="12" y1="8" y2="12" />
								<line x1="12" x2="12.01" y1="16" y2="16" />
							</svg>
						</div>
						<h1
							style={{
								fontSize: "1.5rem",
								fontWeight: 600,
								marginBottom: "0.75rem",
								color: "#111",
							}}
						>
							Something went wrong
						</h1>
						<p
							style={{
								color: "#666",
								marginBottom: "1.5rem",
								lineHeight: 1.5,
							}}
						>
							An unexpected error occurred. Please try again or contact support
							if the problem persists.
						</p>
						{error.digest && (
							<p
								style={{
									fontFamily: "monospace",
									fontSize: "0.75rem",
									color: "#999",
									marginBottom: "1.5rem",
								}}
							>
								Error ID: {error.digest}
							</p>
						)}
						<div
							style={{
								display: "flex",
								gap: "0.75rem",
								justifyContent: "center",
							}}
						>
							<button
								onClick={reset}
								style={{
									padding: "0.625rem 1.25rem",
									fontSize: "0.875rem",
									fontWeight: 500,
									color: "#fff",
									backgroundColor: "#111",
									border: "none",
									borderRadius: "0.375rem",
									cursor: "pointer",
								}}
								type="button"
							>
								Try again
							</button>
							<button
								onClick={() => {
									window.location.href = "/";
								}}
								style={{
									padding: "0.625rem 1.25rem",
									fontSize: "0.875rem",
									fontWeight: 500,
									color: "#111",
									backgroundColor: "#fff",
									border: "1px solid #ddd",
									borderRadius: "0.375rem",
									cursor: "pointer",
								}}
								type="button"
							>
								Go home
							</button>
						</div>
					</div>
				</div>
			</body>
		</html>
	);
}
