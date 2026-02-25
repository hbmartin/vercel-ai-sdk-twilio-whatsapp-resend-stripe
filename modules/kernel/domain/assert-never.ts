import { InternalError } from "./errors";

export function assertNever(value: never): never {
	throw new InternalError(`Unexpected value: ${String(value)}`);
}
