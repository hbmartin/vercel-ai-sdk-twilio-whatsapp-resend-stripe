import { ValidationError } from "@/modules/kernel/domain";

export interface ParsedCsvRow {
	rowNumber: number;
	row: Record<string, string>;
}

interface CsvParserState {
	rows: string[][];
	currentRow: string[];
	currentField: string;
	inQuotes: boolean;
}

function createParserState(): CsvParserState {
	return {
		rows: [],
		currentRow: [],
		currentField: "",
		inQuotes: false,
	};
}

function pushCurrentField(state: CsvParserState): void {
	state.currentRow.push(state.currentField);
	state.currentField = "";
}

function pushCurrentRow(state: CsvParserState): void {
	state.rows.push(state.currentRow);
	state.currentRow = [];
}

function assertQuoteStartAllowed(params: {
	index: number;
	field: string;
}): void {
	if (params.field.length > 0) {
		throw new ValidationError(
			`CSV parsing failed near character ${params.index + 1}: quote must start at beginning of a field.`,
		);
	}
}

function assertClosingQuoteFollower(params: {
	index: number;
	nextChar: string | undefined;
}): void {
	if (
		params.nextChar !== undefined &&
		params.nextChar !== "," &&
		params.nextChar !== "\n"
	) {
		throw new ValidationError(
			`CSV parsing failed near character ${params.index + 1}: unexpected text after closing quote.`,
		);
	}
}

function parseQuotedCharacter(params: {
	state: CsvParserState;
	char: string;
	nextChar: string | undefined;
	index: number;
}): number {
	if (params.char !== '"') {
		params.state.currentField += params.char;
		return params.index;
	}

	if (params.nextChar === '"') {
		params.state.currentField += '"';
		return params.index + 1;
	}

	assertClosingQuoteFollower({
		index: params.index,
		nextChar: params.nextChar,
	});
	params.state.inQuotes = false;
	return params.index;
}

function parseUnquotedCharacter(params: {
	state: CsvParserState;
	char: string;
	index: number;
}): void {
	if (params.char === '"') {
		assertQuoteStartAllowed({
			index: params.index,
			field: params.state.currentField,
		});
		params.state.inQuotes = true;
		return;
	}

	if (params.char === ",") {
		pushCurrentField(params.state);
		return;
	}

	if (params.char === "\n") {
		pushCurrentField(params.state);
		pushCurrentRow(params.state);
		return;
	}

	params.state.currentField += params.char;
}

function parseCsvCells(content: string): string[][] {
	const normalized = content.replace(/\r\n?/g, "\n");
	const state = createParserState();

	for (let index = 0; index < normalized.length; index += 1) {
		const char = normalized[index];
		if (char === undefined) {
			continue;
		}
		const nextChar = normalized[index + 1];

		if (state.inQuotes) {
			index = parseQuotedCharacter({
				state,
				char,
				nextChar,
				index,
			});
			continue;
		}

		parseUnquotedCharacter({ state, char, index });
	}

	if (state.inQuotes) {
		throw new ValidationError("CSV parsing failed: unclosed quoted field.");
	}

	pushCurrentField(state);
	pushCurrentRow(state);

	return state.rows;
}

function assertCsvHeaders(headers: string[]): void {
	if (headers.length === 0 || headers.every((header) => header.length === 0)) {
		throw new ValidationError("CSV parsing failed: header row is empty.");
	}

	const duplicates = new Set<string>();
	const seen = new Set<string>();
	for (const header of headers) {
		if (!header) {
			throw new ValidationError(
				"CSV parsing failed: header names cannot be empty.",
			);
		}
		if (seen.has(header)) {
			duplicates.add(header);
		}
		seen.add(header);
	}

	if (duplicates.size > 0) {
		throw new ValidationError(
			`CSV parsing failed: duplicate header names found (${Array.from(duplicates).join(", ")}).`,
		);
	}
}

function isBlankRow(cells: string[]): boolean {
	return cells.every((cell) => cell.length === 0);
}

function mapDataRow(params: {
	rowNumber: number;
	headers: string[];
	cells: string[];
}): ParsedCsvRow {
	if (params.cells.length !== params.headers.length) {
		throw new ValidationError(
			`CSV parsing failed at row ${params.rowNumber}: expected ${params.headers.length} column(s) but found ${params.cells.length}.`,
		);
	}

	const row: Record<string, string> = {};
	for (const [columnIndex, header] of params.headers.entries()) {
		row[header] = params.cells[columnIndex] ?? "";
	}

	return {
		rowNumber: params.rowNumber,
		row,
	};
}

export function parseTemplateCsvRows(content: string): ParsedCsvRow[] {
	const parsedRows = parseCsvCells(content);
	if (parsedRows.length === 0) {
		throw new ValidationError("CSV parsing failed: file is empty.");
	}

	const [headerCells, ...dataRows] = parsedRows;
	if (!headerCells) {
		throw new ValidationError("CSV parsing failed: missing header row.");
	}

	const headers = headerCells.map((cell) => cell.trim());
	assertCsvHeaders(headers);

	const resultRows: ParsedCsvRow[] = [];
	for (const [dataIndex, dataCells] of dataRows.entries()) {
		if (isBlankRow(dataCells)) {
			continue;
		}
		resultRows.push(
			mapDataRow({
				rowNumber: dataIndex + 2,
				headers,
				cells: dataCells,
			}),
		);
	}

	return resultRows;
}
