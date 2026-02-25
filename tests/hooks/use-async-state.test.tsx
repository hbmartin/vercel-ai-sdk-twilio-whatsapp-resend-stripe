import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useAsyncState } from "@/hooks/use-async-state";

function AsyncStateHarness() {
	const asyncState = useAsyncState<string[]>({ initialData: ["alpha"] });
	const status = asyncState.state.status;
	const data = asyncState.state.data?.join(",") ?? "none";
	const error = asyncState.state.error?.message ?? "none";

	return (
		<div>
			<p>Status: {status}</p>
			<p>Data: {data}</p>
			<p>Error: {error}</p>
			<button onClick={asyncState.setLoading} type="button">
				Set Loading
			</button>
			<button onClick={asyncState.resetLoading} type="button">
				Reset Loading
			</button>
			<button
				onClick={() => asyncState.setSuccess(["beta", "gamma"])}
				type="button"
			>
				Set Success
			</button>
			<button
				onClick={() => asyncState.setError(new Error("request failed"))}
				type="button"
			>
				Set Error
			</button>
		</div>
	);
}

describe("useAsyncState", () => {
	it("transitions loading, success, and error states while preserving payload rules", () => {
		render(<AsyncStateHarness />);

		expect(screen.getByText("Status: success")).toBeTruthy();
		expect(screen.getByText("Data: alpha")).toBeTruthy();
		expect(screen.getByText("Error: none")).toBeTruthy();

		fireEvent.click(screen.getByRole("button", { name: "Set Loading" }));
		expect(screen.getByText("Status: loading")).toBeTruthy();
		expect(screen.getByText("Data: alpha")).toBeTruthy();
		expect(screen.getByText("Error: none")).toBeTruthy();

		fireEvent.click(screen.getByRole("button", { name: "Set Error" }));
		expect(screen.getByText("Status: error")).toBeTruthy();
		expect(screen.getByText("Data: alpha")).toBeTruthy();
		expect(screen.getByText("Error: request failed")).toBeTruthy();

		fireEvent.click(screen.getByRole("button", { name: "Set Success" }));
		expect(screen.getByText("Status: success")).toBeTruthy();
		expect(screen.getByText("Data: beta,gamma")).toBeTruthy();
		expect(screen.getByText("Error: none")).toBeTruthy();

		fireEvent.click(screen.getByRole("button", { name: "Reset Loading" }));
		expect(screen.getByText("Status: loading")).toBeTruthy();
		expect(screen.getByText("Data: none")).toBeTruthy();
		expect(screen.getByText("Error: none")).toBeTruthy();
	});
});
