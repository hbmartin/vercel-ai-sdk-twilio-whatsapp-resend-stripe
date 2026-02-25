import "server-only";

import { getEdgeConfigConnectionString } from "@/modules/ai/config";
import type { EdgeConfigPort } from "@/modules/kernel/application/ports/edge-config";
import { createLogger } from "@/modules/kernel/observability";
import { VercelEdgeConfigAdapter } from "./adapters/edge-config-adapter";

// Types
export type { EdgeConfigPort } from "@/modules/kernel/application/ports/edge-config";
// Adapters
export { VercelEdgeConfigAdapter } from "./adapters/edge-config-adapter";

const logger = createLogger("edge-config");

// ============================================================================
// Factory Functions (pure adapter creation, no environment detection)
// ============================================================================

/**
 * Create a Vercel Edge Config adapter.
 * @param connectionString - Edge Config connection string
 */
export function createEdgeConfigAdapter(
	connectionString: string,
): EdgeConfigPort {
	return new VercelEdgeConfigAdapter(connectionString);
}

/**
 * Create a null Edge Config for local development.
 * Returns null/false for all queries - should NOT be used in production.
 */
function createDevNullEdgeConfig(): EdgeConfigPort {
	return {
		getString: () => Promise.resolve(null),
		get: () => Promise.resolve(null),
		isEnabled: () => Promise.resolve(false),
	};
}

// ============================================================================
// Singleton Getters (environment-specific selection)
// ============================================================================

// Singleton instance
let promptConfigInstance: EdgeConfigPort | null = null;

/**
 * Get the prompt configuration instance.
 */
export function getPromptConfig(): EdgeConfigPort {
	if (promptConfigInstance) {
		return promptConfigInstance;
	}

	const connectionString = getEdgeConfigConnectionString();
	if (connectionString) {
		promptConfigInstance = createEdgeConfigAdapter(connectionString);
	} else {
		logger.warn({
			event: "edge-config.not-configured",
			details: { message: "Edge Config not configured, using null fallback" },
		});
		promptConfigInstance = createDevNullEdgeConfig();
	}

	return promptConfigInstance;
}

/**
 * Reset the singleton instance.
 * Useful for testing to ensure clean state between tests.
 */
export function resetEdgeConfigInstance(): void {
	promptConfigInstance = null;
}
