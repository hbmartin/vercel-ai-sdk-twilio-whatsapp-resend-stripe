export interface CiConfig {
	value: string | undefined;
	isCi: boolean;
}

export function getCiConfig(): CiConfig {
	const value = process.env["CI"];

	return {
		value,
		isCi: value === "true" || value === "1",
	};
}
