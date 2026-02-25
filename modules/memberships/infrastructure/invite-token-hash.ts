import { createHash } from "node:crypto";
import type { InviteToken } from "../domain";

export function hashInviteToken(token: InviteToken): string {
	return createHash("sha256").update(token).digest("hex");
}
