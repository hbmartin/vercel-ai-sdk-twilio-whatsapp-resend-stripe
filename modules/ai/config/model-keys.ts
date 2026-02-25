export const PROVIDER_CHAT_MODEL_KEY = "chat-model" as const;
export const PROVIDER_HAIKU_MODEL_KEY = "chat-model-haiku" as const;

/** All language model keys registered in myProvider. Used to validate WHATSAPP_CHAT_MODEL. */
export const PROVIDER_LANGUAGE_MODEL_KEYS = [
	PROVIDER_CHAT_MODEL_KEY,
	PROVIDER_HAIKU_MODEL_KEY,
] as const;

export type ProviderLanguageModelKey =
	(typeof PROVIDER_LANGUAGE_MODEL_KEYS)[number];
