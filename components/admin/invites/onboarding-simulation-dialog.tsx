"use client";

import { Loader2, Send } from "lucide-react";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { runOnboardingSimulationTurn } from "@/app/admin/actions/invites/invites-actions";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { ExternalUserAuthorityUser } from "@/modules/external-users";
import type {
	OnboardingSimulationResultId,
	SimulationTurnResult,
} from "@/modules/onboarding-simulation";
import type { OnboardingProfile } from "@/modules/users";

interface ChatMessage {
	role: "user" | "assistant";
	content: string;
}

type SimulationPhase =
	| { status: "chatting" }
	| { status: "generating" }
	| {
			status: "completed";
			resultId: OnboardingSimulationResultId;
			summary: string;
			profile: OnboardingProfile;
	  }
	| { status: "error"; message: string };

function phaseFromTurnResult(turnResult: SimulationTurnResult): {
	phase: SimulationPhase;
	assistantText: string | undefined;
} {
	if (turnResult.outcome === "completed") {
		return {
			phase: {
				status: "completed",
				resultId: turnResult.resultId,
				summary: turnResult.summary,
				profile: turnResult.profile,
			},
			assistantText: turnResult.text,
		};
	}
	if (turnResult.outcome === "reply") {
		return { phase: { status: "chatting" }, assistantText: turnResult.text };
	}
	return {
		phase: { status: "error", message: turnResult.error },
		assistantText: undefined,
	};
}

interface SimulationState {
	messages: ChatMessage[];
	phase: SimulationPhase;
	enrichedFields: Record<string, string> | undefined;
}

type SimulationAction =
	| { type: "reset" }
	| { type: "sendMessage"; userMessage: string }
	| { type: "actionError"; message: string }
	| {
			type: "turnReceived";
			result: SimulationTurnResult;
			enrichedFields: Record<string, string> | undefined;
	  }
	| { type: "dismissError" };

const initialSimulationState: SimulationState = {
	messages: [],
	phase: { status: "chatting" },
	enrichedFields: undefined,
};

function simulationReducer(
	state: SimulationState,
	action: SimulationAction,
): SimulationState {
	switch (action.type) {
		case "reset":
			return initialSimulationState;
		case "sendMessage":
			return {
				...state,
				messages: [
					...state.messages,
					{ role: "user", content: action.userMessage },
				],
				phase: { status: "generating" },
			};
		case "actionError":
			return {
				...state,
				phase: { status: "error", message: action.message },
			};
		case "turnReceived": {
			const { phase, assistantText } = phaseFromTurnResult(action.result);
			return {
				...state,
				phase,
				enrichedFields: action.enrichedFields ?? state.enrichedFields,
				messages:
					assistantText !== undefined
						? [...state.messages, { role: "assistant", content: assistantText }]
						: state.messages,
			};
		}
		case "dismissError":
			return {
				...state,
				phase: { status: "chatting" },
			};
	}
}

async function fetchTurnAction(
	externalUser: ExternalUserAuthorityUser,
	messages: ChatMessage[],
	enrichedFields: Record<string, string> | undefined,
): Promise<SimulationAction> {
	try {
		const response = await runOnboardingSimulationTurn({
			target: {
				name: externalUser.name,
				email: externalUser.email,
				externalRef: externalUser.externalRef,
				externalSource: externalUser.externalSource,
			},
			transcript: messages.map((m) => ({
				role: m.role,
				content: m.content,
			})),
			enrichedFields,
		});

		if (!response.success) {
			return { type: "actionError", message: response.error };
		}

		return {
			type: "turnReceived",
			result: response.result,
			enrichedFields: response.enrichedFields,
		};
	} catch (error: unknown) {
		const message = error instanceof Error ? error.message : String(error);
		return { type: "actionError", message };
	}
}

interface OnboardingSimulationDialogProps {
	externalUser: ExternalUserAuthorityUser | undefined;
	open: boolean;
	onClose: () => void;
}

export function OnboardingSimulationDialog({
	externalUser,
	open,
	onClose,
}: OnboardingSimulationDialogProps) {
	const [state, dispatch] = useReducer(
		simulationReducer,
		initialSimulationState,
	);
	const { messages, phase, enrichedFields } = state;
	const [inputValue, setInputValue] = useState("");
	const scrollRef = useRef<HTMLDivElement>(null);
	const apiCallInProgress = useRef(false);

	useEffect(() => {
		if (open) {
			dispatch({ type: "reset" });
			setInputValue("");
		}
	}, [open]);

	useEffect(() => {
		if (scrollRef.current) {
			scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
		}
	});

	useEffect(() => {
		if (
			phase.status !== "generating" ||
			!externalUser ||
			apiCallInProgress.current
		) {
			return;
		}

		apiCallInProgress.current = true;

		const runTurn = async () => {
			const action = await fetchTurnAction(
				externalUser,
				messages,
				enrichedFields,
			);
			dispatch(action);
			apiCallInProgress.current = false;
		};

		runTurn();
	}, [phase, messages, externalUser, enrichedFields]);

	const sendMessage = useCallback(() => {
		if (!externalUser || inputValue.trim().length === 0) {
			return;
		}
		if (phase.status !== "chatting") {
			return;
		}

		setInputValue("");
		dispatch({ type: "sendMessage", userMessage: inputValue.trim() });
	}, [externalUser, inputValue, phase.status]);

	const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
		if (event.key === "Enter" && !event.shiftKey) {
			event.preventDefault();
			sendMessage();
		}
	};

	const handleClose = () => {
		if (phase.status === "generating") {
			return;
		}
		onClose();
	};

	const isInputDisabled =
		phase.status === "generating" || phase.status === "completed";

	return (
		<Dialog onOpenChange={(isOpen) => !isOpen && handleClose()} open={open}>
			<DialogContent className="flex max-h-[80vh] flex-col sm:max-w-2xl">
				<DialogHeader>
					<DialogTitle>Simulate Onboarding</DialogTitle>
					<DialogDescription>
						{externalUser
							? `Simulating onboarding for ${externalUser.name} (${externalUser.email})`
							: "Onboarding simulation"}
					</DialogDescription>
				</DialogHeader>

				<ScrollArea className="flex-1 pr-4" ref={scrollRef}>
					<div className="space-y-4 py-4">
						{messages.length === 0 && (
							<p className="text-center text-muted-foreground text-sm">
								Send a message to start the onboarding simulation.
							</p>
						)}

						{messages.map((msg, i) => (
							<div
								className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
								key={`${msg.role}-${i}`}
							>
								<div
									className={`max-w-[80%] rounded-lg px-4 py-2 text-sm ${
										msg.role === "user"
											? "bg-primary text-primary-foreground"
											: "bg-muted"
									}`}
								>
									<p className="whitespace-pre-wrap">{msg.content}</p>
								</div>
							</div>
						))}

						{phase.status === "generating" && (
							<div className="flex justify-start">
								<div className="flex items-center gap-2 rounded-lg bg-muted px-4 py-2 text-muted-foreground text-sm">
									<Loader2 className="h-4 w-4 animate-spin" />
									Generating response...
								</div>
							</div>
						)}
					</div>
				</ScrollArea>

				{phase.status === "error" && (
					<div className="flex items-center justify-between rounded-lg bg-red-500/20 p-3 text-red-400 text-sm">
						<span>{phase.message}</span>
						<Button
							onClick={() => dispatch({ type: "dismissError" })}
							size="sm"
							type="button"
							variant="ghost"
						>
							Dismiss
						</Button>
					</div>
				)}

				{phase.status === "completed" && (
					<div className="space-y-3 rounded-lg border bg-muted/50 p-4">
						<h4 className="font-medium text-sm">Onboarding Complete</h4>
						<div className="space-y-2 text-sm">
							<div>
								<span className="font-medium">Result ID:</span>{" "}
								<code className="rounded bg-muted px-1 text-xs">
									{phase.resultId}
								</code>
							</div>
							<div>
								<span className="font-medium">Summary:</span>
								<p className="mt-1 text-muted-foreground">{phase.summary}</p>
							</div>
							<details className="mt-2">
								<summary className="cursor-pointer font-medium text-xs">
									Profile Data
								</summary>
								<pre className="mt-1 max-h-40 overflow-auto rounded bg-muted p-2 text-xs">
									{JSON.stringify(phase.profile, null, 2)}
								</pre>
							</details>
						</div>
					</div>
				)}

				<div className="flex items-center gap-2 pt-2">
					<input
						className="flex-1 rounded-lg border bg-background px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-50"
						disabled={isInputDisabled}
						onChange={(event) => setInputValue(event.target.value)}
						onKeyDown={handleKeyDown}
						placeholder={
							isInputDisabled ? "Simulation ended" : "Type a message..."
						}
						type="text"
						value={inputValue}
					/>
					<Button
						disabled={isInputDisabled || inputValue.trim().length === 0}
						onClick={sendMessage}
						size="icon"
						type="button"
					>
						<Send className="h-4 w-4" />
					</Button>
				</div>
			</DialogContent>
		</Dialog>
	);
}
