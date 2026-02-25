import { z } from "zod";

export const USER_STATUSES = [
	"pre_payment",
	"payment_link_sending",
	"payment_link_sent",
	"active",
	"revoked",
	"expired",
] as const;
export const userStatusSchema = z.enum(USER_STATUSES);
export type UserStatus = z.infer<typeof userStatusSchema>;
const PENDING_PAYMENT_USER_STATUSES = new Set<UserStatus>([
	"pre_payment",
	"payment_link_sending",
	"payment_link_sent",
]);
export function isPendingPaymentUserStatus(status: UserStatus): boolean {
	return PENDING_PAYMENT_USER_STATUSES.has(status);
}
