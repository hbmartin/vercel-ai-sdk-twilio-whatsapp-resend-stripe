import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
	AdminProvider,
	useAdminContext,
} from "@/components/admin/admin-context";
import type { AvailableSections } from "@/components/admin/types";

function PermissionsDisplay() {
	const { canEditUsers, availableSections, userEmail } = useAdminContext();
	return (
		<>
			<div data-testid="can-edit">{String(canEditUsers)}</div>
			<div data-testid="sections-loaded">
				{String(availableSections !== undefined)}
			</div>
			<div data-testid="user-email">{userEmail ?? ""}</div>
		</>
	);
}

const allSections: AvailableSections = {
	managers: true,
	access: true,
	audit: true,
	introductions: true,
	invites: true,
	subscriptions: true,
	messages: true,
	events: true,
	templates: true,
	"twilio-alerts": true,
	"email-status": true,
};

describe("AdminProvider", () => {
	it("starts with default permissions and undefined availableSections", () => {
		render(
			<AdminProvider>
				<PermissionsDisplay />
			</AdminProvider>,
		);

		expect(screen.getByTestId("can-edit").textContent).toBe("false");
		expect(screen.getByTestId("sections-loaded").textContent).toBe("false");
		expect(screen.getByTestId("user-email").textContent).toBe("");
	});

	it("uses initial permissions on first render", () => {
		render(
			<AdminProvider
				initialPermissions={{
					canEditUsers: true,
					canManageAccess: false,
					canWriteMessages: true,
					canWriteEvents: true,
					canWriteTemplates: false,
					canWriteInvites: true,
					availableSections: allSections,
					userEmail: "admin@test.com",
				}}
			>
				<PermissionsDisplay />
			</AdminProvider>,
		);

		expect(screen.getByTestId("can-edit").textContent).toBe("true");
		expect(screen.getByTestId("sections-loaded").textContent).toBe("true");
		expect(screen.getByTestId("user-email").textContent).toBe("admin@test.com");
	});
});
