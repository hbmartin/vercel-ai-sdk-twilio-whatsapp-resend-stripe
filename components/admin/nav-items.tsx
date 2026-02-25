import {
	CalendarDays,
	CreditCard,
	EyeOff,
	FileText,
	Filter,
	Handshake,
	LayoutTemplate,
	LogIn,
	type LucideIcon,
	Mailbox,
	MessageCircleWarning,
	MessageSquare,
	ShieldUser,
} from "lucide-react";
import type { VALID_ADMIN_SECTIONS } from "./admin-paths";

export type NavItemKey =
	| "managers"
	| "access"
	| "audit"
	| "funnel"
	| "introductions"
	| "invites"
	| "messages"
	| "subscriptions"
	| "templates"
	| "twilio-alerts"
	| "email-status"
	| "events";

type AdminSection = (typeof VALID_ADMIN_SECTIONS)[number];

export interface NavItem {
	key: NavItemKey;
	label: string;
	href: AdminSection;
	icon: LucideIcon;
}

export const NAV_ITEMS: readonly NavItem[] = [
	{
		key: "managers",
		label: "Managers",
		href: "/admin/managers",
		icon: ShieldUser,
	},
	{
		key: "access",
		label: "Access",
		href: "/admin/access",
		icon: EyeOff,
	},
	{
		key: "audit",
		label: "Audit",
		href: "/admin/audit",
		icon: FileText,
	},
	{
		key: "funnel",
		label: "Funnel",
		href: "/admin/funnel",
		icon: Filter,
	},
	{
		key: "introductions",
		label: "Introductions",
		href: "/admin/introductions",
		icon: Handshake,
	},
	{
		key: "invites",
		label: "Invites",
		href: "/admin/invites",
		icon: LogIn,
	},
	{
		key: "subscriptions",
		label: "Subscriptions",
		href: "/admin/subscriptions",
		icon: CreditCard,
	},
	{
		key: "messages",
		label: "Messages",
		href: "/admin/messages",
		icon: MessageSquare,
	},
	{
		key: "events",
		label: "Events",
		href: "/admin/events",
		icon: CalendarDays,
	},
	{
		key: "templates",
		label: "Templates",
		href: "/admin/templates",
		icon: LayoutTemplate,
	},
	{
		key: "email-status",
		label: "Email Status",
		href: "/admin/email-status",
		icon: Mailbox,
	},
	{
		key: "twilio-alerts",
		label: "Twilio Alerts",
		href: "/admin/twilio-alerts",
		icon: MessageCircleWarning,
	},
];
