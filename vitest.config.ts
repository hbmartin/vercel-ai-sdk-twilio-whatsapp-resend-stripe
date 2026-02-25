import path from "node:path";
import { defineConfig } from "vitest/config";

const isCi = process.env["CI"] === "true" || process.env["CI"] === "1";

export default defineConfig({
	resolve: {
		alias: {
			"@": path.resolve(import.meta.dirname, "."),
		},
	},
	test: {
		environment: "jsdom",
		setupFiles: ["./tests/setup.ts"],
		globalSetup: ["./tests/global-setup.ts"],
		// CI runs with Node 24 and wasm-heavy tests (PGlite). `forks` avoids
		// intermittent worker-thread V8 crashes while preserving local speed.
		pool: isCi ? "forks" : "threads",
		isolate: true,
		clearMocks: true,
		restoreMocks: true,
		reporters: ["dot"],
		include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"],
		exclude: ["node_modules", "dist", "build", "lib/ai/models.test.ts"],
		coverage: {
			provider: "v8",
			reporter: ["text", "text-summary", "lcov", "html", "json-summary"],
			reportsDirectory: "coverage",
			exclude: ["tests/**", "node_modules/**"],
		},
	},
});
