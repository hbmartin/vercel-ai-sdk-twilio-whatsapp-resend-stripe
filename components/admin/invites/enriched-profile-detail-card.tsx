import { Card, CardContent } from "@/components/ui/card";
import type { EnrichedProfileDetailEntry } from "./invites-types";

interface EnrichedProfileDetailCardProps {
	entry: EnrichedProfileDetailEntry | undefined;
}

export function EnrichedProfileDetailCard({
	entry,
}: EnrichedProfileDetailCardProps) {
	if (!entry || entry.status === "loading") {
		return (
			<Card>
				<CardContent className="pt-6">
					<p className="text-muted-foreground text-sm">Loading details...</p>
				</CardContent>
			</Card>
		);
	}

	if (entry.status === "error") {
		return (
			<Card>
				<CardContent className="pt-6">
					<p className="text-red-400 text-sm">{entry.error}</p>
				</CardContent>
			</Card>
		);
	}

	const detail = entry.data;

	if (detail === null) {
		return (
			<Card>
				<CardContent className="pt-6">
					<p className="text-muted-foreground text-sm">
						No enriched profile available
					</p>
				</CardContent>
			</Card>
		);
	}

	const entries = Object.entries(detail);
	if (entries.length === 0) {
		return (
			<Card>
				<CardContent className="pt-6">
					<p className="text-muted-foreground text-sm">
						No enriched fields found
					</p>
				</CardContent>
			</Card>
		);
	}

	return (
		<Card>
			<CardContent className="pt-6">
				<h3 className="mb-3 font-medium text-sm">Enriched Profile</h3>
				<div className="grid gap-x-8 gap-y-2 md:grid-cols-2">
					{entries.map(([key, value]) => (
						<div className="flex gap-2 text-sm" key={key}>
							<span className="font-medium text-muted-foreground">{key}:</span>
							<span>{value}</span>
						</div>
					))}
				</div>
			</CardContent>
		</Card>
	);
}
