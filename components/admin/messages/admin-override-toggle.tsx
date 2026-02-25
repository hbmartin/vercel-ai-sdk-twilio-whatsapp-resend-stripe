"use client";

import { AlertTriangle } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import {
	acquireOverride,
	getOverrideStatus,
	type OverrideStatusResult,
	releaseOverride,
} from "@/app/admin/actions";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { ChatId } from "@/modules/chats";

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000 - 60;
const COUNTDOWN_UPDATE_INTERVAL_MS = 1000;

interface AdminOverrideToggleProps {
	chatId: ChatId;
	adminId: string;
	canWriteMessages: boolean;
	initialOverrideStatus: {
		adminId: string;
		adminEmail: string;
		chatId: string;
		activatedAt: number;
	} | null;
	onOverrideChange: (isActive: boolean) => void;
	latestUserMessageTimestamp: Date | null;
}

const POLL_INTERVAL_MS = 5000;

function computeInitialActive(
	status: AdminOverrideToggleProps["initialOverrideStatus"],
	adminId: string,
): boolean {
	return status !== null && status.adminId === adminId;
}

function computeInitialHeldBy(
	status: AdminOverrideToggleProps["initialOverrideStatus"],
	adminId: string,
): { adminId: string; adminEmail: string } | null {
	if (status !== null && status.adminId !== adminId) {
		return { adminId: status.adminId, adminEmail: status.adminEmail };
	}
	return null;
}

type HeldByValue = { adminId: string; adminEmail: string } | null;

function extractErrorMessage(err: unknown): string {
	return err instanceof Error ? err.message : "Failed to toggle override";
}

function computeTimeRemaining(timestamp: Date | null): number {
	if (!timestamp) {
		return 0;
	}
	const expiresAt = timestamp.getTime() + TWENTY_FOUR_HOURS_MS;
	return Math.max(0, expiresAt - Date.now());
}

function formatTimeRemaining(ms: number): string {
	// Handle sub-minute durations
	if (ms < 60_000) {
		const seconds = Math.ceil(ms / 1000);
		return `${seconds} ${seconds === 1 ? "second" : "seconds"}`;
	}

	const totalMinutes = Math.floor(ms / 1000 / 60);
	const hours = Math.floor(totalMinutes / 60);
	const minutes = totalMinutes % 60;

	if (hours > 0) {
		const hourText = `${hours} ${hours === 1 ? "hour" : "hours"}`;
		if (minutes > 0) {
			const minuteText = `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
			return `${hourText} ${minuteText}`;
		}
		return hourText;
	}
	return `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
}

interface ProcessStatusResponseOptions {
	data: OverrideStatusResult;
	adminId: string;
	isCurrentlyActive: boolean;
	onOverrideChange: (isActive: boolean) => void;
	setIsActive: (v: boolean) => void;
	setHeldBy: (v: HeldByValue) => void;
}

function processStatusResponse({
	data,
	adminId,
	isCurrentlyActive,
	onOverrideChange,
	setIsActive,
	setHeldBy,
}: ProcessStatusResponseOptions): void {
	console.log("processStatusResponse called", { data, isCurrentlyActive });
	if (!data.success) {
		return;
	}
	if (data.override) {
		const isOwnOverride = data.override.adminId === adminId;
		setIsActive(isOwnOverride);
		setHeldBy(
			isOwnOverride
				? null
				: {
						adminId: data.override.adminId,
						adminEmail: data.override.adminEmail,
					},
		);
		if (!isOwnOverride) {
			onOverrideChange(false);
		}
	} else {
		if (isCurrentlyActive) {
			setIsActive(false);
			onOverrideChange(false);
		}
		setHeldBy(null);
	}
}

export function AdminOverrideToggle({
	chatId,
	adminId,
	canWriteMessages,
	initialOverrideStatus,
	onOverrideChange,
	latestUserMessageTimestamp,
}: AdminOverrideToggleProps) {
	const [isActive, setIsActive] = useState(() =>
		computeInitialActive(initialOverrideStatus, adminId),
	);
	const [isLoading, setIsLoading] = useState(false);
	const [pendingAction, setPendingAction] = useState<
		"acquiring" | "releasing" | null
	>(null);
	const [heldBy, setHeldBy] = useState(() =>
		computeInitialHeldBy(initialOverrideStatus, adminId),
	);
	const [error, setError] = useState<string | null>(null);
	const [timeRemaining, setTimeRemaining] = useState(() =>
		computeTimeRemaining(latestUserMessageTimestamp),
	);

	const isActiveRef = useRef(isActive);
	const isReleasingRef = useRef(false);

	useEffect(() => {
		isActiveRef.current = isActive;
	}, [isActive]);

	// Countdown timer effect - updates timeRemaining immediately and then every second
	useEffect(() => {
		const updateTimeRemaining = () =>
			setTimeRemaining(computeTimeRemaining(latestUserMessageTimestamp));

		// Update immediately when timestamp changes
		updateTimeRemaining();

		// Don't start interval if no timestamp or already expired
		if (!latestUserMessageTimestamp) {
			return;
		}

		const currentRemaining = computeTimeRemaining(latestUserMessageTimestamp);
		if (currentRemaining <= 0) {
			return;
		}

		const intervalId = setInterval(
			updateTimeRemaining,
			COUNTDOWN_UPDATE_INTERVAL_MS,
		);

		return () => clearInterval(intervalId);
	}, [latestUserMessageTimestamp]);

	// Auto-release when time expires while override is active
	useEffect(() => {
		if (timeRemaining <= 0 && isActiveRef.current && !isReleasingRef.current) {
			isReleasingRef.current = true;
			releaseOverride(chatId)
				.then((result) => {
					if (result.success) {
						setIsActive(false);
						onOverrideChange(false);
					}
				})
				.catch((err) => {
					console.error("[AdminOverrideToggle] Auto-release error:", err);
				})
				.finally(() => {
					isReleasingRef.current = false;
				});
		}
	}, [timeRemaining, chatId, onOverrideChange]);

	const releaseOverrideOnUnload = useCallback(() => {
		if (isActiveRef.current) {
			navigator.sendBeacon(
				"/api/admin/override/release",
				new Blob([JSON.stringify({ chatId })], { type: "application/json" }),
			);
			onOverrideChange(false);
		}
	}, [chatId, onOverrideChange]);

	useEffect(() => {
		let isCancelled = false;
		let timeoutId: ReturnType<typeof setTimeout> | null = null;

		const scheduleNextPoll = (pollFn: () => Promise<void>) => {
			if (!isCancelled) {
				timeoutId = setTimeout(pollFn, POLL_INTERVAL_MS);
			}
		};

		const handlePollResult = (data: OverrideStatusResult) => {
			processStatusResponse({
				data,
				adminId,
				isCurrentlyActive: isActiveRef.current,
				onOverrideChange,
				setIsActive,
				setHeldBy,
			});
		};

		const poll = async () => {
			try {
				const data = await getOverrideStatus(chatId);
				if (!isCancelled) {
					handlePollResult(data);
				}
			} catch (err) {
				console.error("[AdminOverrideToggle] Polling error:", err);
			}
			scheduleNextPoll(poll);
		};

		timeoutId = setTimeout(poll, POLL_INTERVAL_MS);

		return () => {
			isCancelled = true;
			if (timeoutId) {
				clearTimeout(timeoutId);
			}
		};
	}, [chatId, adminId, onOverrideChange]);

	useEffect(() => {
		const handleBeforeUnload = () => {
			releaseOverrideOnUnload();
		};

		const handleVisibilityChange = () => {
			if (document.visibilityState === "hidden") {
				releaseOverrideOnUnload();
			}
		};

		window.addEventListener("beforeunload", handleBeforeUnload);
		document.addEventListener("visibilitychange", handleVisibilityChange);

		return () => {
			window.removeEventListener("beforeunload", handleBeforeUnload);
			document.removeEventListener("visibilitychange", handleVisibilityChange);
			releaseOverrideOnUnload();
		};
	}, [releaseOverrideOnUnload]);

	const handleToggle = async (checked: boolean) => {
		setIsLoading(true);
		setPendingAction(checked ? "acquiring" : "releasing");
		setError(null);

		const action = checked ? acquireOverride : releaseOverride;
		try {
			const result = await action(chatId);

			if (result.success) {
				setIsActive(checked);
				setHeldBy(checked ? null : heldBy);
				onOverrideChange(checked);
			} else {
				setError(result.error);
			}
		} catch (err) {
			setError(extractErrorMessage(err));
		} finally {
			setIsLoading(false);
			setPendingAction(null);
		}
	};

	if (!canWriteMessages) {
		return null;
	}

	const isExpired = timeRemaining <= 0;

	return (
		<div className="flex flex-col border-b">
			<div className="flex items-center gap-3 px-4 py-3">
				<Switch
					checked={isActive}
					disabled={isLoading || heldBy !== null || isExpired}
					id="admin-override"
					onCheckedChange={handleToggle}
				/>
				<Label className="cursor-pointer" htmlFor="admin-override">
					{pendingAction
						? `Manual Override (${pendingAction} lock...)`
						: "Manual Override"}
				</Label>
				{heldBy && (
					<span className="text-muted-foreground text-sm">
						{heldBy.adminEmail} has control
					</span>
				)}
				{isExpired && (
					<span className="text-red-800 text-sm">
						Cannot send new messages (No user messages in the last 24 hours)
					</span>
				)}
				{!(isExpired || heldBy) && (
					<span className="text-muted-foreground text-sm">
						{formatTimeRemaining(timeRemaining)} remaining to send manual
						messages
					</span>
				)}
				{error && <span className="text-destructive text-sm">{error}</span>}
			</div>
			{isActive && (
				<div className="flex items-center gap-2 bg-destructive/10 px-4 py-2 text-destructive">
					<AlertTriangle className="h-4 w-4" />
					<span className="text-sm">
						AI responses are disabled. You are responding manually.
					</span>
				</div>
			)}
		</div>
	);
}
