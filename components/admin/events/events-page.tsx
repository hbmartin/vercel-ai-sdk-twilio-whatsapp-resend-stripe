"use client";

import { useMemo, useRef, useState } from "react";
import { getEventDetailAction } from "@/app/admin/actions/events";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import type { AdminEventDetail, AdminEventSummary } from "@/modules/events";

type ViewFilter = "upcoming" | "past";

interface EventsPageProps {
	events: AdminEventSummary[];
}

interface EventsPageState {
	view: ViewFilter;
	expandedEventId: number | undefined;
	detail: Record<number, AdminEventDetail | undefined>;
	error: string | undefined;
}

interface RequestDetailOptions {
	shouldMarkLoading: boolean;
}

function toEventKey(summary: AdminEventSummary): string {
	return `${summary.event.externalSource}:${summary.event.externalRef}`;
}

export function toLocalDateString(date: Date): string {
	const year = date.getFullYear();
	const month = String(date.getMonth() + 1).padStart(2, "0");
	const day = String(date.getDate()).padStart(2, "0");
	return `${year}-${month}-${day}`;
}

export function isUpcomingOrUndated({
	dateStr,
	today = toLocalDateString(new Date()),
}: {
	dateStr: string | undefined;
	today?: string;
}): boolean {
	if (!dateStr) {
		return true;
	}
	return dateStr >= today;
}

function formatDate(dateStr: string | undefined): string {
	if (!dateStr) {
		return "TBD";
	}
	return dateStr;
}

function formatCapacity(capacity: number | undefined): string {
	if (capacity === undefined || capacity === 0) {
		return "-";
	}
	return String(capacity);
}

function removeDetailEntry(
	detail: Record<number, AdminEventDetail | undefined>,
	eventId: number,
): Record<number, AdminEventDetail | undefined> {
	const nextDetail = { ...detail };
	delete nextDetail[eventId];
	return nextDetail;
}

function withDetailLoaded({
	prev,
	eventId,
	detail,
}: {
	prev: EventsPageState;
	eventId: number;
	detail: AdminEventDetail;
}): EventsPageState {
	return {
		...prev,
		detail: {
			...prev.detail,
			[eventId]: detail,
		},
		error: prev.expandedEventId === eventId ? undefined : prev.error,
	};
}

function withDetailLoadError({
	prev,
	eventId,
	error,
}: {
	prev: EventsPageState;
	eventId: number;
	error: string;
}): EventsPageState {
	return {
		...prev,
		detail: removeDetailEntry(prev.detail, eventId),
		error: prev.expandedEventId === eventId ? error : prev.error,
	};
}

function withDetailLoading({
	prev,
	eventId,
}: {
	prev: EventsPageState;
	eventId: number;
}): EventsPageState {
	if (Object.hasOwn(prev.detail, eventId)) {
		return prev;
	}

	return {
		...prev,
		detail: {
			...prev.detail,
			[eventId]: undefined,
		},
	};
}

export function EventsPage({ events }: EventsPageProps) {
	const [state, setState] = useState<EventsPageState>({
		view: "upcoming",
		expandedEventId: undefined,
		detail: {},
		error: undefined,
	});
	const detailRequestStatus = useRef<Map<number, "loading" | "loaded">>(
		new Map(),
	);

	const filteredEvents = useMemo(() => {
		return events.filter((summary) =>
			state.view === "upcoming"
				? isUpcomingOrUndated({ dateStr: summary.event.date })
				: !isUpcomingOrUndated({ dateStr: summary.event.date }),
		);
	}, [events, state.view]);

	const requestDetail = (
		summary: AdminEventSummary,
		options: RequestDetailOptions,
	) => {
		const eventId = summary.event.id;
		const status = detailRequestStatus.current.get(eventId);
		if (options.shouldMarkLoading) {
			setState((prev) => withDetailLoading({ prev, eventId }));
		}
		if (status) {
			return;
		}
		detailRequestStatus.current.set(eventId, "loading");

		getEventDetailAction({
			eventExternalSource: summary.event.externalSource,
			eventExternalRef: summary.event.externalRef,
		})
			.then((result) => {
				if (!result.success) {
					detailRequestStatus.current.delete(eventId);
					setState((prev) =>
						withDetailLoadError({ prev, eventId, error: result.error }),
					);
					return;
				}

				detailRequestStatus.current.set(eventId, "loaded");
				setState((prev) =>
					withDetailLoaded({ prev, eventId, detail: result.detail }),
				);
			})
			.catch(() => {
				detailRequestStatus.current.delete(eventId);
				setState((prev) =>
					withDetailLoadError({
						prev,
						eventId,
						error: "Failed to load event detail",
					}),
				);
			});
	};

	const toggleExpand = (summary: AdminEventSummary) => {
		const eventId = summary.event.id;
		if (state.expandedEventId === eventId) {
			setState((prev) => ({
				...prev,
				expandedEventId: undefined,
				error: undefined,
			}));
			return;
		}

		setState((prev) => ({
			...prev,
			expandedEventId: eventId,
			error: undefined,
		}));
		requestDetail(summary, { shouldMarkLoading: true });
	};

	return (
		<div className="space-y-4">
			<div className="flex items-center justify-between">
				<div>
					<h1 className="font-semibold text-xl">Events</h1>
					<p className="text-muted-foreground text-sm">
						All events with RSVP counts and view analytics.
					</p>
				</div>
				<div className="flex items-center gap-4">
					{state.error && (
						<p className="text-destructive text-sm">{state.error}</p>
					)}
					<div className="flex items-center gap-2">
						<label className="font-medium text-sm" htmlFor="past-events-toggle">
							Past events
						</label>
						<Switch
							checked={state.view === "past"}
							id="past-events-toggle"
							onCheckedChange={(checked) =>
								setState((prev) => ({
									...prev,
									view: checked ? "past" : "upcoming",
									expandedEventId: undefined,
								}))
							}
						/>
					</div>
				</div>
			</div>

			{filteredEvents.length === 0 ? (
				<p className="text-muted-foreground text-sm">
					No {state.view === "upcoming" ? "upcoming" : "past"} events.
				</p>
			) : (
				<Table>
					<TableHeader>
						<TableRow>
							<TableHead>Title</TableHead>
							<TableHead>Stage</TableHead>
							<TableHead>Type</TableHead>
							<TableHead>Date</TableHead>
							<TableHead>Location</TableHead>
							<TableHead>Capacity</TableHead>
							<TableHead>RSVPs</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{filteredEvents.map((summary) => {
							const key = toEventKey(summary);
							const eventId = summary.event.id;
							const isExpanded = state.expandedEventId === eventId;
							const detail = state.detail[eventId];
							const isLoadingDetail =
								Object.hasOwn(state.detail, eventId) && detail === undefined;
							return (
								<EventRow
									isExpanded={isExpanded}
									key={key}
									onHover={() =>
										requestDetail(summary, {
											shouldMarkLoading: false,
										})
									}
									onToggle={() => toggleExpand(summary)}
									summary={summary}
								>
									{isExpanded && (
										<EventDetailView
											detail={detail}
											isLoading={isLoadingDetail}
										/>
									)}
								</EventRow>
							);
						})}
					</TableBody>
				</Table>
			)}
		</div>
	);
}

export function EventsPageSkeleton() {
	return (
		<div className="space-y-4 p-4">
			<div className="space-y-2">
				<Skeleton className="h-7 w-36" />
				<Skeleton className="h-4 w-80" />
			</div>
			<div className="flex gap-2">
				<Skeleton className="h-8 w-36" />
				<Skeleton className="h-8 w-20" />
			</div>
			<Table>
				<TableHeader>
					<TableRow>
						<TableHead>Title</TableHead>
						<TableHead>Stage</TableHead>
						<TableHead>Type</TableHead>
						<TableHead>Date</TableHead>
						<TableHead>Location</TableHead>
						<TableHead>Capacity</TableHead>
						<TableHead>RSVPs</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{["row-1", "row-2", "row-3", "row-4", "row-5"].map((rowKey) => (
						<TableRow key={rowKey}>
							<TableCell>
								<Skeleton className="h-4 w-40" />
							</TableCell>
							<TableCell>
								<Skeleton className="h-4 w-20" />
							</TableCell>
							<TableCell>
								<Skeleton className="h-4 w-20" />
							</TableCell>
							<TableCell>
								<Skeleton className="h-4 w-24" />
							</TableCell>
							<TableCell>
								<Skeleton className="h-4 w-24" />
							</TableCell>
							<TableCell>
								<Skeleton className="h-4 w-16" />
							</TableCell>
							<TableCell>
								<Skeleton className="h-4 w-12" />
							</TableCell>
						</TableRow>
					))}
				</TableBody>
			</Table>
		</div>
	);
}

function EventRow({
	summary,
	isExpanded,
	onHover,
	onToggle,
	children,
}: {
	summary: AdminEventSummary;
	isExpanded: boolean;
	onHover: () => void;
	onToggle: () => void;
	children: React.ReactNode;
}) {
	return (
		<>
			<TableRow
				className="cursor-pointer"
				data-expanded={isExpanded}
				onClick={onToggle}
				onMouseEnter={onHover}
			>
				<TableCell className="font-medium">{summary.event.title}</TableCell>
				<TableCell>
					{summary.event.stage ? (
						<Badge variant="outline">{summary.event.stage}</Badge>
					) : (
						<span className="text-muted-foreground text-xs">—</span>
					)}
				</TableCell>
				<TableCell>
					{summary.event.eventType ?? (
						<span className="text-muted-foreground text-xs">—</span>
					)}
				</TableCell>
				<TableCell>{formatDate(summary.event.date)}</TableCell>
				<TableCell>{summary.event.venue.city}</TableCell>
				<TableCell>{formatCapacity(summary.event.guests)}</TableCell>
				<TableCell>
					<Badge variant="secondary">{summary.rsvpCount}</Badge>
				</TableCell>
			</TableRow>
			{children && (
				<TableRow>
					<TableCell className="p-4" colSpan={7}>
						{children}
					</TableCell>
				</TableRow>
			)}
		</>
	);
}

function EventDetailView({
	detail,
	isLoading,
}: {
	detail: AdminEventDetail | undefined;
	isLoading: boolean;
}) {
	if (isLoading) {
		return (
			<Card>
				<CardContent className="pt-6">
					<p className="text-muted-foreground text-sm">Loading details...</p>
				</CardContent>
			</Card>
		);
	}

	if (!detail) {
		return null;
	}

	return (
		<Card>
			<CardContent className="pt-6">
				<div className="grid gap-6 md:grid-cols-2">
					<div>
						<h3 className="mb-2 font-medium text-sm">
							RSVPs ({detail.rsvps.length})
						</h3>
						{detail.rsvps.length === 0 ? (
							<p className="text-muted-foreground text-xs">No RSVPs yet.</p>
						) : (
							<ul className="space-y-1">
								{detail.rsvps.map((rsvp) => (
									<li className="text-sm" key={rsvp.id}>
										{rsvp.userName}{" "}
										<span className="text-muted-foreground text-xs">
											{rsvp.rsvpedAt.toLocaleDateString()}
										</span>
									</li>
								))}
							</ul>
						)}
					</div>
					<div>
						<h3 className="mb-2 font-medium text-sm">
							Shown via AI ({detail.views.length})
						</h3>
						{detail.views.length === 0 ? (
							<p className="text-muted-foreground text-xs">No views yet.</p>
						) : (
							<ul className="space-y-1">
								{detail.views.map((view) => (
									<li className="text-sm" key={view.id}>
										{view.userName}{" "}
										<span className="text-muted-foreground text-xs">
											{view.viewedAt.toLocaleDateString()}
										</span>
									</li>
								))}
							</ul>
						)}
					</div>
				</div>
			</CardContent>
		</Card>
	);
}
