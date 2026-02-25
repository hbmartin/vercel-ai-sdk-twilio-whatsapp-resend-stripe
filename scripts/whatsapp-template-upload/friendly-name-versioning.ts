export interface FriendlyNameVersionResult {
	friendlyName: string;
	renamed: boolean;
	warning?: string;
}

const VERSION_SUFFIX_REGEX = /^(.*)_v(\d+)$/;

function getNextVersionedName(name: string): string {
	const match = VERSION_SUFFIX_REGEX.exec(name);
	if (!match) {
		return `${name}_v2`;
	}

	const baseName = match[1] ?? "";
	const currentVersionText = match[2] ?? "1";
	const currentVersion = Number.parseInt(currentVersionText, 10);
	const nextVersion = Number.isNaN(currentVersion)
		? 2
		: Math.max(currentVersion + 1, 2);
	return `${baseName}_v${nextVersion}`;
}

export function reserveFriendlyNameWithVersion(params: {
	friendlyName: string;
	reservedNames: Set<string>;
}): FriendlyNameVersionResult {
	if (!params.reservedNames.has(params.friendlyName)) {
		params.reservedNames.add(params.friendlyName);
		return {
			friendlyName: params.friendlyName,
			renamed: false,
		};
	}

	let candidate = getNextVersionedName(params.friendlyName);
	while (params.reservedNames.has(candidate)) {
		candidate = getNextVersionedName(candidate);
	}

	params.reservedNames.add(candidate);
	return {
		friendlyName: candidate,
		renamed: true,
		warning: `Duplicate friendlyName '${params.friendlyName}' renamed to '${candidate}'.`,
	};
}
