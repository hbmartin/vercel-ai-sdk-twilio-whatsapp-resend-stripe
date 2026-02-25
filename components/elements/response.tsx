"use client";

import { memo, type ReactNode } from "react";
import { cn } from "@/lib/utils";

interface ResponseProps {
	className?: string;
	children?: ReactNode;
}

export const Response = memo(
	({ className, children }: ResponseProps) => (
		<div className={cn("whitespace-pre-wrap break-words", className)}>
			{children}
		</div>
	),
	(prevProps, nextProps) => prevProps.children === nextProps.children,
);

Response.displayName = "Response";
