export type { Clock } from "./application/ports/clock";
export {
	type NormalizedEmail,
	normalizedEmailSchema,
} from "./validation/email";
export { isRecord } from "./validation/type-guards";
export { parseOptional } from "./validation/zod-utils";
