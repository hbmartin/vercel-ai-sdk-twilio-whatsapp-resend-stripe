import type { AdminOverride } from "@/modules/admin";

// ============================================================================
// Result Types
// ============================================================================

export type OverrideResult =
	| {
			success: true;
			override: AdminOverride.Acquire.Result | null;
	  }
	| { success: false; error: string };

export type OverrideStatusResult =
	| {
			success: true;
			override: AdminOverride.State | null;
	  }
	| { success: false; error: string };
