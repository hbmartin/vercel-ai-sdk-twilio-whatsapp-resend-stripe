import type { LogFields } from "../types";

export interface ErrorNotificationContext {
	service: string;
	fields: LogFields;
	requestId?: string | undefined;
	userId?: string | undefined;
	chatId?: string | undefined;
}

export interface ErrorNotifier {
	notify(context: ErrorNotificationContext): void;
}
