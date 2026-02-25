import "server-only";

import {
	getPushoverCredentials,
	type PushoverCredentials,
} from "@/modules/kernel/config/pushover";

export type PushoverConfig = PushoverCredentials;

export function getPushoverConfig(): PushoverConfig | null {
	return getPushoverCredentials();
}
