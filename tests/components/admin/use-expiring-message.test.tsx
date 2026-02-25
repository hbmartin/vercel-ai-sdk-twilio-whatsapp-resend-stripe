import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useExpiringMessage } from "@/components/admin/invites/use-expiring-message";

function ExpiringMessageHarness() {
	const { message, showMessage } = useExpiringMessage({ durationMs: 1000 });

	return (
		<div>
			<button onClick={() => showMessage("Saved")} type="button">
				Show
			</button>
			{message && <span>{message}</span>}
		</div>
	);
}

describe("useExpiringMessage", () => {
	it("auto-clears the message after the configured duration", async () => {
		vi.useFakeTimers();
		try {
			render(<ExpiringMessageHarness />);
			fireEvent.click(screen.getByRole("button", { name: "Show" }));

			expect(screen.getByText("Saved")).toBeTruthy();

			await act(async () => {
				await vi.advanceTimersByTimeAsync(1000);
			});

			expect(screen.queryByText("Saved")).toBeNull();
		} finally {
			vi.useRealTimers();
		}
	});

	it("clears pending timeout on unmount", () => {
		vi.useFakeTimers();
		const clearTimeoutSpy = vi.spyOn(globalThis, "clearTimeout");
		try {
			const { unmount } = render(<ExpiringMessageHarness />);
			fireEvent.click(screen.getByRole("button", { name: "Show" }));

			unmount();

			expect(clearTimeoutSpy).toHaveBeenCalled();
		} finally {
			vi.useRealTimers();
		}
	});
});
