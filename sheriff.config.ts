import { type SheriffConfig, sameTag } from "@softarc/sheriff-core";

/**
 * Sheriff configuration for module boundary enforcement.
 *
 * This enforces:
 * 1. Module boundaries - modules access each other through barrels (public API)
 * 2. Layer boundaries - domain/application cannot import infrastructure
 * 3. Cross-module rules - infrastructure access goes through composition roots
 *
 * Works alongside:
 * - .dependency-cruiser.js (additional architectural rules)
 * - tests/architecture/layer-boundaries.test.ts (architectural unit tests)
 */
export const config: SheriffConfig = {
	entryPoints: {
		admin: "./modules/admin/index.ts",
		ai: "./modules/ai/index.ts",
		chats: "./modules/chats/index.ts",
		email: "./modules/email/index.ts",
		events: "./modules/events/index.ts",
		introductions: "./modules/introductions/index.ts",
		kernel: "./modules/kernel/index.ts",
		memberships: "./modules/memberships/index.ts",
		messages: "./modules/messages/index.ts",
		notifications: "./modules/notifications/index.ts",
		users: "./modules/users/index.ts",
		votes: "./modules/votes/index.ts",
		webhooks: "./modules/webhooks/index.ts",
		whatsapp: "./modules/whatsapp/index.ts",
		branding: "./modules/branding/index.ts",
		suggestions: "./modules/suggestions/index.ts",
		"onboarding-simulation": "./modules/onboarding-simulation/index.ts",
	},

	enableBarrelLess: true,

	modules: {
		// === MODULE BARRELS (public API) ===
		// Files at module root (index.ts, factory.ts) - can export domain, ports, use-cases
		"modules/<module>": ["module:<module>", "layer:barrel"],

		// === DOMAIN LAYER (pure business logic) ===
		"modules/<module>/domain": ["module:<module>", "layer:domain"],
		"modules/<module>/domain/<domain>": ["module:<module>", "layer:domain"],
		"modules/<module>/domain/<domain>/<file>": [
			"module:<module>",
			"layer:domain",
		],

		// === APPLICATION LAYER ===
		"modules/<module>/application/ports": ["module:<module>", "layer:ports"],
		"modules/<module>/application/ports/<port>": [
			"module:<module>",
			"layer:ports",
		],
		"modules/<module>/application/ports/<port>/<file>": [
			"module:<module>",
			"layer:ports",
		],
		"modules/<module>/application/use-cases": [
			"module:<module>",
			"layer:use-cases",
		],
		"modules/<module>/application/use-cases/<useCase>": [
			"module:<module>",
			"layer:use-cases",
		],
		"modules/<module>/application/use-cases/<useCase>/<file>": [
			"module:<module>",
			"layer:use-cases",
		],
		"modules/<module>/application/cache": ["module:<module>", "layer:cache"],
		"modules/<module>/application/cache/<cache>": [
			"module:<module>",
			"layer:cache",
		],
		"modules/<module>/application/cache/<cache>/<file>": [
			"module:<module>",
			"layer:cache",
		],
		"modules/<module>/application": ["module:<module>", "layer:application"],
		"modules/<module>/application/<area>": [
			"module:<module>",
			"layer:application",
		],
		"modules/<module>/application/<area>/<file>": [
			"module:<module>",
			"layer:application",
		],

		// === INFRASTRUCTURE LAYER (adapters) ===
		"modules/<module>/infrastructure": [
			"module:<module>",
			"layer:infrastructure",
		],
		"modules/<module>/infrastructure/<adapter>": [
			"module:<module>",
			"layer:infrastructure",
		],
		"modules/<module>/infrastructure/<adapter>/<file>": [
			"module:<module>",
			"layer:infrastructure",
		],

		// === TRANSPORT LAYER (HTTP handlers) ===
		"modules/<module>/transport": ["module:<module>", "layer:transport"],
		"modules/<module>/transport/<transport>": [
			"module:<module>",
			"layer:transport",
		],
		"modules/<module>/transport/<transport>/<file>": [
			"module:<module>",
			"layer:transport",
		],

		// === KERNEL SHARED UTILITIES ===
		"modules/kernel/observability": ["module:kernel", "layer:observability"],
		"modules/kernel/observability/<area>": [
			"module:kernel",
			"layer:observability",
		],
		"modules/kernel/observability/<area>/<file>": [
			"module:kernel",
			"layer:observability",
		],
		"modules/kernel/utils": ["module:kernel", "layer:utils"],
		"modules/kernel/validation": ["module:kernel", "layer:validation"],
		"modules/kernel/validation/<area>": ["module:kernel", "layer:validation"],
		"modules/kernel/validation/<area>/<file>": [
			"module:kernel",
			"layer:validation",
		],

		// === CONFIG LAYER ===
		"modules/<module>/config": ["module:<module>", "layer:config"],
		"modules/<module>/config/<config>": ["module:<module>", "layer:config"],
		"modules/<module>/config/<config>/<file>": [
			"module:<module>",
			"layer:config",
		],

		// === SUPPORTING MODULE AREAS ===
		"modules/<module>/tools": ["module:<module>", "layer:application"],
		"modules/<module>/tools/<tool>": ["module:<module>", "layer:application"],
		"modules/<module>/tools/<tool>/<file>": [
			"module:<module>",
			"layer:application",
		],
		"modules/<module>/templates": ["module:<module>", "layer:application"],
		"modules/<module>/templates/<template>": [
			"module:<module>",
			"layer:application",
		],
		"modules/<module>/templates/<template>/<file>": [
			"module:<module>",
			"layer:application",
		],

		// === LIB (foundational) ===
		lib: "lib",

		// === COMPOSITION LAYER (wires modules together) ===
		"app/composition": "composition",

		// === APP LAYER (Next.js routes) ===
		app: "app",

		// === UI LAYER ===
		components: "ui",
		hooks: "ui",
	},

	depRules: {
		// === MODULE BOUNDARY RULES ===
		// Modules can access: same module, kernel, other modules' barrels, lib
		"module:*": [sameTag, "module:kernel", "layer:barrel", "lib"],

		// === LAYER DEPENDENCY RULES ===

		// Barrel (index.ts, factory.ts): exports public API, receives instances
		// CANNOT import infrastructure - must receive instances from composition
		"layer:barrel": [
			"layer:barrel",
			"layer:domain",
			"layer:ports",
			"layer:use-cases",
			"layer:cache",
			"layer:application",
			"layer:config",
			// NOTE: layer:infrastructure intentionally NOT included
			"layer:transport",
			"layer:observability",
			"layer:utils",
			"layer:validation",
			"lib",
		],

		// Domain: pure business logic, no IO knowledge
		"layer:domain": [
			"layer:domain",
			"layer:barrel",
			"layer:observability",
			"layer:validation",
			"lib",
		],

		// Ports: interfaces/contracts, depend only on domain types
		"layer:ports": [
			"layer:domain",
			"layer:barrel",
			"layer:observability",
			"layer:validation",
			"lib",
		],

		// Use-cases: orchestrate business logic
		"layer:use-cases": [
			"layer:domain",
			"layer:barrel",
			"layer:ports",
			"layer:cache",
			"layer:use-cases",
			"layer:application",
			"layer:config",
			"layer:observability",
			"layer:validation",
			"lib",
		],

		// Cache policies: internal to application layer
		"layer:cache": [
			"layer:domain",
			"layer:barrel",
			"layer:ports",
			"layer:cache",
			"layer:config",
			"layer:observability",
			"layer:validation",
			"lib",
		],

		// Application (general): aggregates use-cases, cache, ports
		"layer:application": [
			"layer:domain",
			"layer:barrel",
			"layer:ports",
			"layer:use-cases",
			"layer:cache",
			// Same-layer collaboration inside a module; cross-module remains blocked by module:* sameTag.
			"layer:application",
			"layer:config",
			"layer:observability",
			"layer:validation",
			"lib",
		],

		// Config: environment and module settings
		"layer:config": [
			"layer:domain",
			"layer:config",
			"layer:validation",
			"layer:observability",
			"lib",
		],

		// Infrastructure: implements ports
		// Can only import same-module infrastructure (via sameTag on module:*)
		// Cross-module infra access must go through barrels
		"layer:infrastructure": [
			"layer:domain",
			"layer:barrel",
			"layer:ports",
			// NOTE: layer:infrastructure NOT included - prevents cross-module infra imports
			"layer:observability",
			"layer:validation",
			"lib",
		],

		// Transport: HTTP handlers, calls use-cases
		"layer:transport": [
			"layer:domain",
			"layer:barrel",
			"layer:ports",
			"layer:use-cases",
			"layer:application",
			"layer:transport",
			"layer:observability",
			"layer:validation",
			"lib",
		],

		// === KERNEL SHARED LAYERS ===
		// Observability can access domain types (e.g., branded IDs for log context)
		"layer:observability": [
			"layer:domain",
			"layer:config",
			"layer:ports",
			"lib",
		],
		"layer:utils": ["lib"],
		"layer:validation": ["lib"],

		// === FOUNDATION ===
		lib: "lib",

		// === COMPOSITION LAYER ===
		// Can import everything - this is where wiring happens
		composition: ["module:*", "layer:*", "lib"],

		// === APP LAYER ===
		app: [
			"module:*",
			"layer:barrel",
			"layer:domain",
			"layer:ports",
			"layer:use-cases",
			"layer:cache",
			"layer:application",
			"layer:transport",
			"layer:observability",
			"layer:utils",
			"layer:validation",
			"composition",
			"lib",
			"ui",
		],

		// === UI LAYER ===
		ui: ["ui", "lib", "module:kernel"],

		// === UNTAGGED FILES ===
		noTag: ["noTag", "module:*", "layer:*", "lib", "app", "ui", "composition"],
	},
};
