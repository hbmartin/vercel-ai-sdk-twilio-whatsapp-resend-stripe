"use client";

import { Moon as MoonIcon, Sun as SunIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";

export function ThemeToggle() {
	const { setTheme, resolvedTheme } = useTheme();

	return (
		<Button
			aria-label="Toggle theme"
			onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
			size="icon"
			type="button"
			variant="ghost"
		>
			<SunIcon aria-hidden="true" className="hidden size-4 dark:block" />
			<MoonIcon aria-hidden="true" className="block size-4 dark:hidden" />
			<span className="sr-only">Toggle light or dark appearance</span>
		</Button>
	);
}
