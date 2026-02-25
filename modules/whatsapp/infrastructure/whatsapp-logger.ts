import type { WhatsAppLogger } from "../application/ports/whatsapp-logger";
import { logWhatsAppEvent } from "./observability";

export function createWhatsAppLogger(): WhatsAppLogger {
	return {
		log: (level, fields) => logWhatsAppEvent(level, fields),
	};
}
