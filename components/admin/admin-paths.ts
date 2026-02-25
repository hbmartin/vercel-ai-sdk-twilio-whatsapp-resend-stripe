export const ADMIN_LAST_PAGE_COOKIE = "__Host-admin-last-page";

export const VALID_ADMIN_SECTIONS = [
	"/admin/managers",
	"/admin/access",
	"/admin/audit",
	"/admin/introductions",
	"/admin/invites",
	"/admin/subscriptions",
	"/admin/funnel",
	"/admin/messages",
	"/admin/events",
	"/admin/templates",
	"/admin/email-status",
	"/admin/twilio-alerts",
] as const;

// Only allow /admin/<section> or /admin/<section>/<id> with safe characters
// \w (alphanumeric + underscore) and hyphen only — rejects %, ?, #, and all
// encoded characters. Safe because values come from usePathname() which returns
// decoded pathnames without query strings or fragments.
const VALID_ADMIN_PATH_RE = /^\/admin\/[\w-]+(\/[\w-]+)*$/;

export function isValidAdminPath(path: string): boolean {
	if (!VALID_ADMIN_PATH_RE.test(path)) {
		return false;
	}
	return VALID_ADMIN_SECTIONS.some(
		(prefix) => path === prefix || path.startsWith(`${prefix}/`),
	);
}
