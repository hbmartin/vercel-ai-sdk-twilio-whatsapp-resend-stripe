import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { EnrichedProfileDetailCard } from "@/components/admin/invites/enriched-profile-detail-card";

describe("EnrichedProfileDetailCard", () => {
	it("renders arbitrary enriched field key/value pairs", () => {
		render(
			<EnrichedProfileDetailCard
				entry={{
					status: "loaded",
					data: {
						"Favorite Venue": "Private supper clubs",
						"Conversation Arc": "Macro and hard-tech",
					},
				}}
			/>,
		);

		expect(screen.getByText("Favorite Venue:")).toBeTruthy();
		expect(screen.getByText("Private supper clubs")).toBeTruthy();
		expect(screen.getByText("Conversation Arc:")).toBeTruthy();
		expect(screen.getByText("Macro and hard-tech")).toBeTruthy();
	});

	it("shows empty-state text when no profile is available", () => {
		render(
			<EnrichedProfileDetailCard entry={{ status: "loaded", data: null }} />,
		);

		expect(screen.getByText("No enriched profile available")).toBeTruthy();
	});
});
