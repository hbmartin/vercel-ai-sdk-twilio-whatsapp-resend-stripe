import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SendInviteDialog } from "@/components/admin/invites/send-invite-dialog";

const EXTERNAL_USER = {
	name: "Alice Smith",
	email: "alice@example.com",
	phone: "+15555550101",
	externalSource: "attio" as const,
	externalRef: "attio-1" as const,
};

describe("SendInviteDialog", () => {
	it("renders external user details and default trial days", () => {
		render(
			<SendInviteDialog
				defaultTrialDays={30}
				externalUser={EXTERNAL_USER}
				formatPhone={() => "+1 555 555 0101"}
				isSubmitting={false}
				onClose={vi.fn()}
				onConfirm={vi.fn()}
				open={true}
			/>,
		);

		expect(screen.getByText("Alice Smith")).toBeTruthy();
		expect(screen.getByText("alice@example.com")).toBeTruthy();
		expect(screen.getByText("+1 555 555 0101")).toBeTruthy();
		expect(
			(screen.getByLabelText("Trial Days") as HTMLInputElement).value,
		).toBe("30");
	});

	it("calls onConfirm with undefined override when value equals default", async () => {
		const onConfirm = vi.fn();

		render(
			<SendInviteDialog
				defaultTrialDays={30}
				externalUser={EXTERNAL_USER}
				formatPhone={(phone) => phone}
				isSubmitting={false}
				onClose={vi.fn()}
				onConfirm={onConfirm}
				open={true}
			/>,
		);

		fireEvent.click(screen.getByRole("button", { name: "Send Invite" }));

		await waitFor(() => {
			expect(onConfirm).toHaveBeenCalledWith({
				trialDaysOverride: undefined,
			});
		});
	});

	it("calls onConfirm with override when value differs from default", async () => {
		const onConfirm = vi.fn();

		render(
			<SendInviteDialog
				defaultTrialDays={30}
				externalUser={EXTERNAL_USER}
				formatPhone={(phone) => phone}
				isSubmitting={false}
				onClose={vi.fn()}
				onConfirm={onConfirm}
				open={true}
			/>,
		);

		fireEvent.change(screen.getByLabelText("Trial Days"), {
			target: { value: "14" },
		});

		expect(screen.getByText("Default is 30 days.")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Send Invite" }));

		await waitFor(() => {
			expect(onConfirm).toHaveBeenCalledWith({
				trialDaysOverride: 14,
			});
		});
	});

	it("validates trial days when the value is outside supported bounds", async () => {
		const onConfirm = vi.fn();

		render(
			<SendInviteDialog
				defaultTrialDays={30}
				externalUser={EXTERNAL_USER}
				formatPhone={(phone) => phone}
				isSubmitting={false}
				onClose={vi.fn()}
				onConfirm={onConfirm}
				open={true}
			/>,
		);

		const input = screen.getByLabelText("Trial Days");
		fireEvent.change(input, {
			target: { value: "-1" },
		});

		expect(
			screen.getByText("Trial days must be a number less than 100."),
		).toBeTruthy();
		expect(
			(
				screen.getByRole("button", {
					name: "Send Invite",
				}) as HTMLButtonElement
			).disabled,
		).toBe(true);
		fireEvent.click(screen.getByRole("button", { name: "Send Invite" }));

		await waitFor(() => {
			expect(onConfirm).not.toHaveBeenCalled();
		});
	});
});
