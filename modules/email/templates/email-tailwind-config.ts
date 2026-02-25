import type { TailwindConfig } from "@react-email/components";

export const emailTailwindConfig: TailwindConfig = {
	theme: {
		extend: {
			colors: {
				brand: "#c6a96f",
				"brand-hover": "#b89b5f",
				"brand-foreground": "#1a1a1a",
				"neutral-dark": "#1a1a1a",
				"neutral-dark-surface": "#2a2a2a",
				"neutral-light": "#efefef",
			},
		},
	},
};
