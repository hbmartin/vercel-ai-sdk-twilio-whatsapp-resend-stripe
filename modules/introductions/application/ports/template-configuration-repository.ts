export interface TemplateConfigRecord {
	id: string;
	actionKey: string;
	contentSid: string;
	description: string | undefined;
	createdAt: Date;
	updatedAt: Date;
}

export interface TemplateConfigurationRepository {
	getByActionKey: (params: {
		actionKey: string;
	}) => Promise<TemplateConfigRecord | undefined>;
	upsert: (params: {
		actionKey: string;
		contentSid: string;
		description?: string | undefined;
	}) => Promise<void>;
}
