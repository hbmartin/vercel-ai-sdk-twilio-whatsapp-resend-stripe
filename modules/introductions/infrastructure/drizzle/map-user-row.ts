import type { user as userTable } from "@/modules/kernel/infrastructure/db/schema";
import { parseUserRecord, type User } from "@/modules/users/domain";

export function mapUserRow(row: typeof userTable.$inferSelect): User {
	return parseUserRecord({
		id: row.id,
		email: row.email,
		phone: row.phone,
		name: row.name,
		kind: row.kind,
		status: row.status,
		externalSource: row.externalSource,
		externalRef: row.externalRef,
		lastExternalVerificationAt: row.lastExternalVerificationAt,
		onboardingProfile: row.onboardingProfile,
		onboardingSummary: row.onboardingSummary,
	});
}
