import type { Logger } from "@/modules/kernel/observability";
import {
	isScopeType,
	isValidPermissionKey,
	normalizeScope,
	type PermissionKey,
	type PermissionScope,
} from "../../domain";

export function tryMapPermissionKey(params: {
	value: string;
	logger: Logger;
	eventName: string;
}): PermissionKey | undefined {
	if (!isValidPermissionKey(params.value)) {
		params.logger.error({
			event: params.eventName,
			details: { permissionKey: params.value },
		});
		return;
	}
	return params.value;
}

export function tryMapScope(params: {
	scopeType: string;
	scopeId: string | null;
	logger: Logger;
	eventName: string;
}): PermissionScope | undefined {
	if (!isScopeType(params.scopeType)) {
		params.logger.error({
			event: params.eventName,
			details: { scopeType: params.scopeType, scopeId: params.scopeId },
		});
		return;
	}
	try {
		return normalizeScope({
			scopeType: params.scopeType,
			scopeId: params.scopeId ?? undefined,
		});
	} catch (error) {
		params.logger.error({
			event: params.eventName,
			details: { scopeType: params.scopeType, scopeId: params.scopeId },
			error: error instanceof Error ? error.message : String(error),
		});
		return;
	}
}
