import { z } from "zod";
import { type NormalizedEmail, normalizedEmailSchema } from "@/modules/kernel";
import {
	asChatId,
	asUserId,
	type ChatId,
	type UserId,
} from "@/modules/kernel/domain";

export namespace AdminOverride {
	// Core entity - represents the domain state
	export interface State {
		adminId: UserId;
		adminEmail: NormalizedEmail;
		chatId: ChatId;
		activatedAt: number;
	}

	/** Zod schema for validating AdminOverride.State in cache */
	export const StateSchema = z.object({
		adminId: z.string().transform(asUserId),
		adminEmail: normalizedEmailSchema,
		chatId: z.string().transform(asChatId),
		activatedAt: z.number(),
	});

	// Identifies who holds an override (without chat context)
	export interface Holder {
		adminId: UserId;
		adminEmail: NormalizedEmail;
	}

	// Shared param types for composition
	export interface ChatParams {
		chatId: ChatId;
	}

	export interface AdminParams {
		adminId: UserId;
		adminEmail: NormalizedEmail;
	}

	// Acquire use case
	export namespace Acquire {
		export interface Params extends ChatParams, AdminParams {}
		export type Result =
			| { acquired: true }
			| { acquired: false; heldBy: Holder };
	}

	// Release use case
	export namespace Release {
		export interface Params {
			adminId: UserId;
			chatId: ChatId;
		}
		export interface Result {
			released: boolean;
		}
	}

	// GetStatus use case
	export namespace GetStatus {
		export interface Params extends ChatParams {}
		export type Result = State | null;
	}

	// CheckActive use case
	export namespace CheckActive {
		export interface Params extends ChatParams {}
		export interface Result {
			isActive: boolean;
		}
	}
}
