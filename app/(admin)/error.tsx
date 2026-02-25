"use client";

import * as Sentry from "@sentry/nextjs";
import { AlertCircle } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function AdminError({
	error,
	reset,
}: {
	error: Error & { digest?: string };
	reset: () => void;
}) {
	useEffect(() => {
		console.error("Admin error:", error);
		Sentry.captureException(error);
	}, [error]);

	return (
		<div className="flex flex-1 items-center justify-center p-6">
			<div className="max-w-md text-center">
				<div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-destructive/10">
					<AlertCircle className="size-6 text-destructive" />
				</div>
				<h1 className="mb-2 font-semibold text-xl">Something went wrong</h1>
				<p className="mb-6 text-muted-foreground text-sm">
					An error occurred while loading this page. Please try again or contact
					support if the problem persists.
				</p>
				{error.digest && (
					<p className="mb-4 font-mono text-muted-foreground text-xs">
						Error ID: {error.digest}
					</p>
				)}
				<div className="flex justify-center gap-3">
					<Button onClick={reset} size="sm" type="button">
						Try again
					</Button>
					<Button
						onClick={() => {
							window.location.href = "/admin";
						}}
						size="sm"
						type="button"
						variant="outline"
					>
						Back to Admin
					</Button>
				</div>
			</div>
		</div>
	);
}
