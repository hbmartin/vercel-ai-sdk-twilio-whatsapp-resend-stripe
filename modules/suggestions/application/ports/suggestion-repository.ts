import type { Suggestion } from "../../domain";

export interface SaveSuggestionsParams {
	suggestions: Suggestion[];
}

export interface SuggestionRepository {
	save: (params: SaveSuggestionsParams) => Promise<unknown>;
	getByDocumentId: (documentId: string) => Promise<Suggestion[]>;
}
