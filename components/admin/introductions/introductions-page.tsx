"use client";

import { Loader2, RefreshCw } from "lucide-react";
import {
	type Dispatch,
	type RefObject,
	type SetStateAction,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	createDemoIntroductionRequestAction,
	type DemoUserItem,
	generateIntroDraftAction,
	getIntroductionRequestDetailAction,
	type IntroductionsAdminDataSource,
	listDemoUsersAction,
	listIntroductionRequestsAction,
	searchInternalCandidatesAction,
	sendIntroductionAction,
} from "@/app/admin/actions/introductions";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAsyncState } from "@/hooks/use-async-state";
import { INTRODUCTIONS_ADMIN_DATA_SOURCES } from "@/modules/introductions";
import { MIN_INTRODUCTION_MESSAGE_LENGTH } from "@/modules/introductions/domain";

type RequestsResult = Awaited<
	ReturnType<typeof listIntroductionRequestsAction>
>;
type RequestsSuccess = Extract<RequestsResult, { success: true }>;
type IntroductionRequestListItem = RequestsSuccess["requests"][number];

type DetailResult = Awaited<
	ReturnType<typeof getIntroductionRequestDetailAction>
>;
type DetailSuccess = Extract<DetailResult, { success: true }>;
type IntroductionRequestDetail = DetailSuccess["detail"];

type InternalSearchResult = Awaited<
	ReturnType<typeof searchInternalCandidatesAction>
>;
type InternalSearchSuccess = Extract<InternalSearchResult, { success: true }>;
type CandidateItem = InternalSearchSuccess["candidates"][number];

type DraftResult = Awaited<ReturnType<typeof generateIntroDraftAction>>;
type DraftSuccess = Extract<DraftResult, { success: true }>;
type DraftData = DraftSuccess["draft"];

type DraftState =
	| { status: "idle" }
	| { status: "loading" }
	| { status: "error"; error: string }
	| { status: "ready"; data: DraftData; aiIntro: string };

const INITIAL_DRAFT_STATE: DraftState = { status: "idle" };

interface IntroductionsPageProps {
	initialRequests: IntroductionRequestListItem[];
	initialOpenOnly: boolean;
	initialDemoMode: boolean;
	initialRequestId?: string | undefined;
	canWriteIntroductions: boolean;
	canUseDemoMode: boolean;
}

function formatDate(value: Date | string): string {
	const date = typeof value === "string" ? new Date(value) : value;
	if (Number.isNaN(date.getTime())) {
		return typeof value === "string" ? value : "";
	}
	return new Intl.DateTimeFormat("en-US", {
		month: "short",
		day: "numeric",
		year: "numeric",
	}).format(date);
}

function getRequestRawMessage(detail: IntroductionRequestDetail): string {
	return detail.originalMessages
		.map((message) => String(message["text"] ?? ""))
		.filter((text) => text.trim().length > 0)
		.join("\n\n");
}

function ExternalAttributes({
	attributes,
}: {
	attributes: Record<string, string> | undefined;
}) {
	const entries = Object.entries(attributes ?? {});
	if (entries.length === 0) {
		return null;
	}
	return (
		<>
			{entries.map(([key, value]) => (
				<p key={key}>
					{key}: {value}
				</p>
			))}
		</>
	);
}

function showErrorToast(message: string): void {
	toast({
		type: "error",
		description: message,
	});
}

function invokeAsync(task: () => Promise<void>): void {
	task().catch(() => undefined);
}

async function loadRequestDetailTask(params: {
	requestId: string;
	version: number;
	mode: IntroductionsAdminDataSource;
	requestDetailVersionRef: React.RefObject<number>;
	setIsDetailLoading: (value: boolean) => void;
	setDetail: (detail: IntroductionRequestDetail | undefined) => void;
	setIsDetailOpen: (value: boolean) => void;
}): Promise<void> {
	params.setIsDetailLoading(true);
	const result = await getIntroductionRequestDetailAction({
		requestId: params.requestId,
		mode: params.mode,
	});
	if (params.requestDetailVersionRef.current !== params.version) {
		return;
	}
	params.setIsDetailLoading(false);
	if (!result.success) {
		showErrorToast(result.error);
		return;
	}
	params.setDetail(result.detail);
	params.setIsDetailOpen(true);
}

async function searchCandidatesTask(params: {
	requesterUserId: string;
	query: string;
	version: number;
	mode: IntroductionsAdminDataSource;
	searchRequestVersionRef: RefObject<number>;
	setIsInternalSearchLoading: (value: boolean) => void;
	setInternalCandidates: (candidates: CandidateItem[]) => void;
}): Promise<void> {
	const internalResult = await searchInternalCandidatesAction({
		requesterUserId: params.requesterUserId,
		query: params.query,
		limit: 20,
		mode: params.mode,
	});
	if (params.searchRequestVersionRef.current !== params.version) {
		return;
	}
	params.setIsInternalSearchLoading(false);
	if (!internalResult.success) {
		showErrorToast(internalResult.error);
		return;
	}
	params.setInternalCandidates(internalResult.candidates);
}

async function generateDraftTask(params: {
	requestId: string;
	candidateUserId: string;
	version: number;
	mode: IntroductionsAdminDataSource;
	draftRequestVersionRef: RefObject<number>;
	setDraftState: (state: DraftState) => void;
	setEditedIntro: Dispatch<SetStateAction<string>>;
}): Promise<void> {
	params.setDraftState({ status: "loading" });
	const result = await generateIntroDraftAction({
		requestId: params.requestId,
		candidateUserId: params.candidateUserId,
		mode: params.mode,
	});
	if (params.draftRequestVersionRef.current !== params.version) {
		return;
	}
	if (!result.success) {
		params.setDraftState({ status: "error", error: result.error });
		return;
	}

	params.setDraftState({
		status: "ready",
		data: result.draft,
		aiIntro: result.draft.aiIntro,
	});
	params.setEditedIntro((currentValue) =>
		currentValue.length === 0 ? result.draft.aiIntro : currentValue,
	);
}

async function sendIntroductionTask(params: {
	requestId: string;
	selectedUserId: string;
	aiIntro: string;
	editedIntro: string;
	openOnly: boolean;
	mode: IntroductionsAdminDataSource;
	setIsSending: (value: boolean) => void;
	setIsConfirmOpen: (value: boolean) => void;
	setIsDetailOpen: (value: boolean) => void;
	setSelectedCandidateUserId: (value: string | undefined) => void;
	reloadRequests: (openOnly: boolean) => Promise<void>;
}): Promise<void> {
	params.setIsSending(true);
	const result = await sendIntroductionAction({
		requestId: params.requestId,
		selectedUserId: params.selectedUserId,
		aiIntro: params.aiIntro,
		editedIntro: params.editedIntro,
		mode: params.mode,
	});
	params.setIsSending(false);
	if (!result.success) {
		showErrorToast(result.error);
		return;
	}

	if (result.result.outcome === "conflict") {
		showErrorToast(
			`These users were already introduced on ${formatDate(result.result.introducedAt)}.`,
		);
		return;
	}

	if (result.result.outcome === "email_failed") {
		showErrorToast("Introduction was reserved, but the email failed to send.");
	} else if (params.mode === INTRODUCTIONS_ADMIN_DATA_SOURCES.demo) {
		const previewInfo = result.emailPreview
			? ` (Preview: "${result.emailPreview.subject}" to ${result.emailPreview.recipients.join(", ")})`
			: "";
		toast({
			type: "success",
			description: `Demo introduction recorded for ${result.result.requesterName} and ${result.result.candidateName}. No email was sent.${previewInfo}`,
		});
	} else {
		toast({
			type: "success",
			description: `Introduction sent to ${result.result.requesterName} and ${result.result.candidateName}.`,
		});
	}

	params.setIsConfirmOpen(false);
	params.setIsDetailOpen(false);
	params.setSelectedCandidateUserId(undefined);
	await params.reloadRequests(params.openOnly);
}

interface IntroductionsPageController {
	openOnly: boolean;
	demoMode: boolean;
	requests: IntroductionRequestListItem[];
	requestsStatus: "loading" | "success" | "error";
	detail: IntroductionRequestDetail | undefined;
	isDetailOpen: boolean;
	isDetailLoading: boolean;
	candidateQuery: string;
	internalCandidates: CandidateItem[];
	isInternalSearchLoading: boolean;
	selectedCandidateUserId: string | undefined;
	selectedCandidate: CandidateItem | undefined;
	isConfirmOpen: boolean;
	isDraftLoading: boolean;
	draftError: string | undefined;
	editedIntro: string;
	draftData: DraftData | undefined;
	isSending: boolean;
	canSendIntro: boolean;
	isDemoRequestOpen: boolean;
	demoUsers: DemoUserItem[];
	isDemoRequestSubmitting: boolean;
	setOpenOnly: (value: boolean) => void;
	setDemoMode: (value: boolean) => void;
	setIsDetailOpen: (value: boolean) => void;
	setIsConfirmOpen: (value: boolean) => void;
	setCandidateQuery: (value: string) => void;
	setEditedIntro: (value: string) => void;
	refreshRequests: () => void;
	selectRequest: (requestId: string) => void;
	selectCandidate: (candidateUserId: string) => void;
	openConfirmationDialog: () => void;
	retryDraftGeneration: () => void;
	sendIntroduction: () => void;
	openDemoRequestDialog: () => void;
	setIsDemoRequestOpen: (value: boolean) => void;
	submitDemoRequest: (params: {
		requesterUserId: string;
		messageText: string;
		notes?: string;
	}) => void;
}

function useIntroductionsPageController(
	props: IntroductionsPageProps,
): IntroductionsPageController {
	const [openOnly, setOpenOnly] = useState(props.initialOpenOnly);
	const [demoMode, setDemoModeState] = useState(props.initialDemoMode);
	const mode: IntroductionsAdminDataSource = demoMode
		? INTRODUCTIONS_ADMIN_DATA_SOURCES.demo
		: INTRODUCTIONS_ADMIN_DATA_SOURCES.live;
	const {
		state: requestsState,
		resetLoading: resetRequests,
		setLoading: setRequestsLoading,
		setSuccess: setRequestsSuccess,
		setError: setRequestsError,
	} = useAsyncState<IntroductionRequestListItem[]>({
		initialData: props.initialRequests,
	});
	const [isDemoRequestOpen, setIsDemoRequestOpen] = useState(false);
	const [demoUsers, setDemoUsers] = useState<DemoUserItem[]>([]);
	const [isDemoRequestSubmitting, setIsDemoRequestSubmitting] = useState(false);
	const [detail, setDetail] = useState<IntroductionRequestDetail | undefined>();
	const [isDetailOpen, setIsDetailOpen] = useState(false);
	const [isDetailLoading, setIsDetailLoading] = useState(false);
	const [candidateQuery, setCandidateQuery] = useState("");
	const [internalCandidates, setInternalCandidates] = useState<CandidateItem[]>(
		[],
	);
	const [isInternalSearchLoading, setIsInternalSearchLoading] = useState(false);
	const [selectedCandidateUserId, setSelectedCandidateUserId] = useState<
		string | undefined
	>(undefined);
	const [isConfirmOpen, setIsConfirmOpen] = useState(false);
	const [draftState, setDraftState] = useState<DraftState>(INITIAL_DRAFT_STATE);
	const [editedIntro, setEditedIntroState] = useState("");
	const [isSending, setIsSending] = useState(false);
	const searchRequestVersion = useRef(0);
	const requestsVersion = useRef(0);
	const requestDetailVersion = useRef(0);
	const draftRequestVersion = useRef(0);

	const selectedCandidate = useMemo(
		() =>
			internalCandidates.find(
				(candidate) => candidate.user.id === selectedCandidateUserId,
			),
		[internalCandidates, selectedCandidateUserId],
	);

	const canSendIntro =
		(draftState.status === "ready" || draftState.status === "error") &&
		!isSending &&
		editedIntro.trim().length >= MIN_INTRODUCTION_MESSAGE_LENGTH;

	const loadRequests = useCallback(
		async (nextOpenOnly: boolean) => {
			const version = requestsVersion.current + 1;
			requestsVersion.current = version;
			setRequestsLoading();
			const result = await listIntroductionRequestsAction({
				openOnly: nextOpenOnly,
				mode,
			});
			if (requestsVersion.current !== version) {
				return;
			}
			if (!result.success) {
				setRequestsError(new Error(result.error));
				showErrorToast(result.error);
				return;
			}

			setRequestsSuccess(result.requests);
		},
		[mode, setRequestsError, setRequestsLoading, setRequestsSuccess],
	);

	const loadRequestDetail = useCallback(
		(requestId: string) => {
			const version = requestDetailVersion.current + 1;
			requestDetailVersion.current = version;
			return loadRequestDetailTask({
				requestId,
				version,
				mode,
				requestDetailVersionRef: requestDetailVersion,
				setIsDetailLoading,
				setDetail,
				setIsDetailOpen,
			});
		},
		[mode],
	);

	const generateDraft = useCallback(async () => {
		if (!(detail && selectedCandidate)) {
			return;
		}
		const version = draftRequestVersion.current + 1;
		draftRequestVersion.current = version;
		await generateDraftTask({
			requestId: detail.requestId,
			candidateUserId: selectedCandidate.user.id,
			version,
			mode,
			draftRequestVersionRef: draftRequestVersion,
			setDraftState,
			setEditedIntro: setEditedIntroState,
		});
	}, [detail, mode, selectedCandidate]);

	const sendIntroduction = useCallback(async () => {
		if (!(detail && selectedCandidate)) {
			return;
		}
		const aiIntro = draftState.status === "ready" ? draftState.aiIntro : "";
		await sendIntroductionTask({
			requestId: detail.requestId,
			selectedUserId: selectedCandidate.user.id,
			aiIntro,
			editedIntro,
			openOnly,
			mode,
			setIsSending,
			setIsConfirmOpen,
			setIsDetailOpen,
			setSelectedCandidateUserId,
			reloadRequests: loadRequests,
		});
	}, [
		draftState,
		detail,
		editedIntro,
		loadRequests,
		mode,
		openOnly,
		selectedCandidate,
	]);

	const refreshRequests = useCallback(() => {
		invokeAsync(async () => {
			await loadRequests(openOnly);
		});
	}, [loadRequests, openOnly]);

	const selectRequest = useCallback(
		(requestId: string) => {
			setSelectedCandidateUserId(undefined);
			setCandidateQuery("");
			invokeAsync(async () => {
				await loadRequestDetail(requestId);
			});
		},
		[loadRequestDetail],
	);

	const selectCandidate = useCallback((candidateUserId: string) => {
		setSelectedCandidateUserId(candidateUserId);
	}, []);

	const openConfirmationDialog = useCallback(() => {
		if (!selectedCandidate) {
			return;
		}
		setEditedIntroState("");
		setIsConfirmOpen(true);
		invokeAsync(generateDraft);
	}, [generateDraft, selectedCandidate]);

	const retryDraftGeneration = useCallback(() => {
		invokeAsync(generateDraft);
	}, [generateDraft]);

	useEffect(() => {
		refreshRequests();
	}, [refreshRequests]);

	useEffect(() => {
		const requestId = props.initialRequestId;
		if (!requestId) {
			return;
		}
		invokeAsync(async () => {
			await loadRequestDetail(requestId);
		});
	}, [loadRequestDetail, props.initialRequestId]);

	useEffect(() => {
		if (!(detail && props.canWriteIntroductions)) {
			setInternalCandidates([]);
			return;
		}

		const version = searchRequestVersion.current + 1;
		searchRequestVersion.current = version;
		setIsInternalSearchLoading(true);
		const timeout = setTimeout(() => {
			invokeAsync(async () => {
				await searchCandidatesTask({
					requesterUserId: detail.requester.id,
					query: candidateQuery,
					version,
					mode,
					searchRequestVersionRef: searchRequestVersion,
					setIsInternalSearchLoading,
					setInternalCandidates,
				});
			});
		}, 300);

		return () => {
			clearTimeout(timeout);
		};
	}, [candidateQuery, detail, mode, props.canWriteIntroductions]);

	const setEditedIntro = useCallback((value: string) => {
		setEditedIntroState(value);
	}, []);

	const setDemoMode = useCallback(
		(value: boolean) => {
			if (value === demoMode) {
				return;
			}
			requestsVersion.current += 1;
			requestDetailVersion.current += 1;
			searchRequestVersion.current += 1;
			draftRequestVersion.current += 1;
			setDemoModeState(value);
			resetRequests();
			setIsDetailLoading(false);
			setIsInternalSearchLoading(false);
			setDetail(undefined);
			setIsDetailOpen(false);
			setSelectedCandidateUserId(undefined);
			setCandidateQuery("");
		},
		[demoMode, resetRequests],
	);

	const openDemoRequestDialog = useCallback(() => {
		invokeAsync(async () => {
			const result = await listDemoUsersAction();
			if (!result.success) {
				showErrorToast(result.error);
				return;
			}
			setDemoUsers(result.users);
			setIsDemoRequestOpen(true);
		});
	}, []);

	const submitDemoRequest = useCallback(
		(params: {
			requesterUserId: string;
			messageText: string;
			notes?: string;
		}) => {
			invokeAsync(async () => {
				setIsDemoRequestSubmitting(true);
				const result = await createDemoIntroductionRequestAction(params);
				setIsDemoRequestSubmitting(false);
				if (!result.success) {
					showErrorToast(result.error);
					return;
				}
				setIsDemoRequestOpen(false);
				toast({
					type: "success",
					description: "Demo introduction request created.",
				});
				await loadRequests(openOnly);
			});
		},
		[loadRequests, openOnly],
	);

	return {
		openOnly,
		demoMode,
		requests: requestsState.data ?? [],
		requestsStatus: requestsState.status,
		detail,
		isDetailOpen,
		isDetailLoading,
		candidateQuery,
		internalCandidates,
		isInternalSearchLoading,
		selectedCandidateUserId,
		selectedCandidate,
		isConfirmOpen,
		isDraftLoading: draftState.status === "loading",
		draftError: draftState.status === "error" ? draftState.error : undefined,
		editedIntro,
		draftData: draftState.status === "ready" ? draftState.data : undefined,
		isSending,
		canSendIntro,
		isDemoRequestOpen,
		demoUsers,
		isDemoRequestSubmitting,
		setOpenOnly,
		setDemoMode,
		setIsDetailOpen,
		setIsConfirmOpen,
		setCandidateQuery,
		setEditedIntro,
		refreshRequests,
		selectRequest,
		selectCandidate,
		openConfirmationDialog,
		retryDraftGeneration,
		sendIntroduction,
		openDemoRequestDialog,
		setIsDemoRequestOpen,
		submitDemoRequest,
	};
}

interface RequestsTableProps {
	requests: IntroductionRequestListItem[];
	status: "loading" | "success" | "error";
	onSelectRequest: (requestId: string) => void;
}

function RequestsTable({
	requests,
	status,
	onSelectRequest,
}: RequestsTableProps) {
	return (
		<div className="rounded-md border">
			<table className="w-full">
				<thead className="border-b bg-muted/40">
					<tr>
						<th className="px-4 py-3 text-left font-medium text-sm">
							Requester Name
						</th>
						<th className="px-4 py-3 text-left font-medium text-sm">
							Request Summary
						</th>
						<th className="px-4 py-3 text-left font-medium text-sm">
							Intros Made
						</th>
						<th className="px-4 py-3 text-left font-medium text-sm">
							Requested On
						</th>
					</tr>
				</thead>
				<tbody>
					{requests.map((request) => (
						<tr
							className="cursor-pointer border-b hover:bg-muted/30"
							key={request.id}
							onClick={() => onSelectRequest(request.id)}
						>
							<td className="px-4 py-3 text-sm">{request.requesterName}</td>
							<td className="px-4 py-3 text-sm">{request.requestSummary}</td>
							<td className="px-4 py-3 text-sm">{request.introsMade}</td>
							<td className="px-4 py-3 text-sm">
								{formatDate(request.createdAt)}
							</td>
						</tr>
					))}
					{status === "error" && (
						<tr>
							<td
								className="px-4 py-8 text-center text-muted-foreground text-sm"
								colSpan={4}
							>
								{requests.length === 0
									? "Error loading introduction requests."
									: "Error refreshing introduction requests. Showing last known results."}
							</td>
						</tr>
					)}
					{status === "loading" && (
						<tr>
							<td
								className="px-4 py-8 text-center text-muted-foreground text-sm"
								colSpan={4}
							>
								Loading introduction requests...
							</td>
						</tr>
					)}
					{status === "success" && requests.length === 0 && (
						<tr>
							<td
								className="px-4 py-8 text-center text-muted-foreground text-sm"
								colSpan={4}
							>
								No introduction requests found.
							</td>
						</tr>
					)}
				</tbody>
			</table>
		</div>
	);
}

interface CandidateResultsProps {
	title: string;
	candidates: CandidateItem[];
	selectedCandidateUserId: string | undefined;
	onSelectCandidate: (candidateUserId: string) => void;
	emptyLabel: string;
	showSearchingHint?: boolean | undefined;
}

function CandidateResults({
	title,
	candidates,
	selectedCandidateUserId,
	onSelectCandidate,
	emptyLabel,
	showSearchingHint = false,
}: CandidateResultsProps) {
	return (
		<div className="rounded border">
			<p className="border-b px-3 py-2 font-medium text-sm">{title}</p>
			<div className="max-h-48 overflow-y-auto">
				{showSearchingHint && (
					<div className="px-3 py-2 text-muted-foreground text-sm">
						Searching additional attributes...
					</div>
				)}
				{candidates.map((candidate) => {
					const disabled = candidate.introducedAt !== null;
					const selected = candidate.user.id === selectedCandidateUserId;
					return (
						<button
							className={`w-full border-b px-3 py-2 text-left text-sm last:border-0 ${
								disabled
									? "cursor-not-allowed bg-muted/40 text-muted-foreground"
									: "hover:bg-muted/30"
							} ${selected ? "bg-muted" : ""}`}
							disabled={disabled}
							key={`${title}-${candidate.user.id}`}
							onClick={() => onSelectCandidate(candidate.user.id)}
							type="button"
						>
							<div>{candidate.user.name}</div>
							<div className="text-muted-foreground text-xs">
								{candidate.user.email}
							</div>
							{candidate.introducedAt !== null && (
								<div className="text-xs">
									Introduced on {formatDate(candidate.introducedAt)}
								</div>
							)}
						</button>
					);
				})}
				{candidates.length === 0 && !showSearchingHint && (
					<div className="px-3 py-6 text-center text-muted-foreground text-sm">
						{emptyLabel}
					</div>
				)}
			</div>
		</div>
	);
}

interface RequestDetailDialogProps {
	detail: IntroductionRequestDetail | undefined;
	isOpen: boolean;
	isLoading: boolean;
	canWriteIntroductions: boolean;
	candidateQuery: string;
	setCandidateQuery: (value: string) => void;
	isInternalSearchLoading: boolean;
	internalCandidates: CandidateItem[];
	selectedCandidateUserId: string | undefined;
	onSelectCandidate: (candidateUserId: string) => void;
	onOpenChange: (open: boolean) => void;
	onOpenConfirmationDialog: () => void;
	canOpenConfirmation: boolean;
}

function RequestDetailDialog({
	detail,
	isOpen,
	isLoading,
	canWriteIntroductions,
	candidateQuery,
	setCandidateQuery,
	isInternalSearchLoading,
	internalCandidates,
	selectedCandidateUserId,
	onSelectCandidate,
	onOpenChange,
	onOpenConfirmationDialog,
	canOpenConfirmation,
}: RequestDetailDialogProps) {
	return (
		<Dialog onOpenChange={onOpenChange} open={isOpen}>
			<DialogContent className="max-h-[90vh] overflow-y-auto overflow-x-hidden sm:max-w-4xl">
				<DialogHeader>
					<DialogTitle>Introduction Request</DialogTitle>
					<DialogDescription>
						Review request details and choose a candidate.
					</DialogDescription>
				</DialogHeader>

				{isLoading && (
					<div className="flex items-center text-muted-foreground text-sm">
						<Loader2 className="mr-2 h-4 w-4 animate-spin" />
						Loading request detail...
					</div>
				)}

				{detail && (
					<div className="space-y-4">
						<div className="rounded border p-3">
							<p className="font-semibold text-sm">Raw Message</p>
							<p className="mt-2 whitespace-pre-line break-words text-sm">
								{getRequestRawMessage(detail)}
							</p>
						</div>
						<div className="rounded border p-3">
							<p className="font-semibold text-sm">Structured Data</p>
							<pre className="mt-2 overflow-x-auto whitespace-pre text-xs">
								{JSON.stringify(detail.structuredCriteria, null, 2)}
							</pre>
						</div>
						<div className="rounded border p-3 text-sm">
							<p className="font-semibold">Requester Profile</p>
							<p className="mt-1">
								{detail.requester.name} ({detail.requester.email})
							</p>
							<ExternalAttributes
								attributes={detail.requesterExternalAttributes}
							/>
						</div>

						{canWriteIntroductions ? (
							<div className="space-y-3">
								<div className="flex items-center gap-2">
									<Input
										onChange={(event) => setCandidateQuery(event.target.value)}
										placeholder="Search users by name..."
										value={candidateQuery}
									/>
									{isInternalSearchLoading && (
										<Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
									)}
								</div>
								<CandidateResults
									candidates={internalCandidates}
									emptyLabel="No internal candidates."
									onSelectCandidate={onSelectCandidate}
									selectedCandidateUserId={selectedCandidateUserId}
									title="Internal Results"
								/>
							</div>
						) : (
							<div className="rounded border p-3 text-muted-foreground text-sm">
								You can view requests, but INTRODUCTIONS_WRITE is required to
								fulfill them.
							</div>
						)}
					</div>
				)}

				<DialogFooter>
					<Button
						onClick={() => onOpenChange(false)}
						type="button"
						variant="outline"
					>
						Close
					</Button>
					{canWriteIntroductions && (
						<Button
							disabled={!canOpenConfirmation}
							onClick={onOpenConfirmationDialog}
							type="button"
						>
							Make Introduction
						</Button>
					)}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

interface ConfirmIntroductionDialogProps {
	isOpen: boolean;
	detail: IntroductionRequestDetail | undefined;
	selectedCandidate: CandidateItem | undefined;
	draftData: DraftData | undefined;
	isDraftLoading: boolean;
	draftError: string | undefined;
	editedIntro: string;
	onEditedIntroChange: (value: string) => void;
	onRetryDraft: () => void;
	onOpenChange: (open: boolean) => void;
	onSendIntroduction: () => void;
	canSendIntro: boolean;
	isSending: boolean;
}

function ConfirmIntroductionDialog({
	isOpen,
	detail,
	selectedCandidate,
	draftData,
	isDraftLoading,
	draftError,
	editedIntro,
	onEditedIntroChange,
	onRetryDraft,
	onOpenChange,
	onSendIntroduction,
	canSendIntro,
	isSending,
}: ConfirmIntroductionDialogProps) {
	return (
		<Dialog onOpenChange={onOpenChange} open={isOpen}>
			<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-5xl">
				<DialogHeader>
					<DialogTitle>Confirm Introduction</DialogTitle>
					<DialogDescription>
						Review both profiles, edit the intro draft, and send.
					</DialogDescription>
				</DialogHeader>

				{detail && selectedCandidate && (
					<div className="space-y-4">
						<div className="grid gap-4 md:grid-cols-2">
							<div className="rounded border p-3 text-sm">
								<p className="font-semibold">{detail.requester.name}</p>
								<p>{detail.requester.email}</p>
								<ExternalAttributes
									attributes={draftData?.requesterExternalAttributes}
								/>
							</div>
							<div className="rounded border p-3 text-sm">
								<p className="font-semibold">{selectedCandidate.user.name}</p>
								<p>{selectedCandidate.user.email}</p>
								<ExternalAttributes
									attributes={draftData?.candidateExternalAttributes}
								/>
							</div>
						</div>

						<div className="space-y-2">
							<div className="flex items-center justify-between">
								<p className="font-semibold text-sm">Draft Message</p>
								<div className="flex items-center gap-2">
									{isDraftLoading && (
										<span className="text-muted-foreground text-xs">
											Generating draft...
										</span>
									)}
									{draftError && (
										<Button
											onClick={onRetryDraft}
											size="sm"
											type="button"
											variant="outline"
										>
											Retry
										</Button>
									)}
								</div>
							</div>
							{draftError && (
								<p className="text-destructive text-sm">{draftError}</p>
							)}
							<textarea
								className="min-h-48 w-full rounded border bg-background p-3 text-sm"
								onChange={(event) => onEditedIntroChange(event.target.value)}
								placeholder="Write your introduction..."
								value={editedIntro}
							/>
							<p className="text-muted-foreground text-xs">
								{editedIntro.trim().length}/{MIN_INTRODUCTION_MESSAGE_LENGTH}{" "}
								minimum characters
							</p>
						</div>
					</div>
				)}

				<DialogFooter>
					<Button
						disabled={isSending}
						onClick={() => onOpenChange(false)}
						type="button"
						variant="outline"
					>
						Cancel
					</Button>
					<Button
						disabled={!canSendIntro}
						onClick={onSendIntroduction}
						type="button"
					>
						{isSending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
						Send Introduction
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

interface CreateDemoRequestDialogProps {
	isOpen: boolean;
	demoUsers: DemoUserItem[];
	isSubmitting: boolean;
	onOpenChange: (open: boolean) => void;
	onSubmit: (params: {
		requesterUserId: string;
		messageText: string;
		notes?: string;
	}) => void;
}

function CreateDemoRequestDialog({
	isOpen,
	demoUsers,
	isSubmitting,
	onOpenChange,
	onSubmit,
}: CreateDemoRequestDialogProps) {
	const [selectedUserId, setSelectedUserId] = useState("");
	const [messageText, setMessageText] = useState("");
	const [notes, setNotes] = useState("");

	const canSubmit =
		selectedUserId.length > 0 && messageText.trim().length > 0 && !isSubmitting;

	return (
		<Dialog onOpenChange={onOpenChange} open={isOpen}>
			<DialogContent className="sm:max-w-lg">
				<DialogHeader>
					<DialogTitle>Create Demo Request</DialogTitle>
					<DialogDescription>
						Create a demo introduction request using a demo user as requester.
					</DialogDescription>
				</DialogHeader>

				<div className="space-y-4">
					<div>
						<label
							className="mb-1 block font-medium text-sm"
							htmlFor="demo-requester-select"
						>
							Requester (demo user)
						</label>
						<select
							className="w-full rounded border bg-background p-2 text-sm"
							id="demo-requester-select"
							onChange={(e) => setSelectedUserId(e.target.value)}
							value={selectedUserId}
						>
							<option value="">Select a demo user...</option>
							{demoUsers.map((user) => (
								<option key={user.id} value={user.id}>
									{user.name} ({user.email})
								</option>
							))}
						</select>
					</div>

					<div>
						<label
							className="mb-1 block font-medium text-sm"
							htmlFor="demo-message-text"
						>
							Request message
						</label>
						<textarea
							className="min-h-24 w-full rounded border bg-background p-2 text-sm"
							id="demo-message-text"
							onChange={(e) => setMessageText(e.target.value)}
							placeholder="e.g. I'm looking for someone in fintech who can help with..."
							value={messageText}
						/>
					</div>

					<div>
						<label
							className="mb-1 block font-medium text-sm"
							htmlFor="demo-notes"
						>
							Notes (optional)
						</label>
						<Input
							id="demo-notes"
							onChange={(e) => setNotes(e.target.value)}
							placeholder="Admin notes..."
							value={notes}
						/>
					</div>
				</div>

				<DialogFooter>
					<Button
						disabled={isSubmitting}
						onClick={() => onOpenChange(false)}
						type="button"
						variant="outline"
					>
						Cancel
					</Button>
					<Button
						disabled={!canSubmit}
						onClick={() =>
							onSubmit({
								requesterUserId: selectedUserId,
								messageText: messageText.trim(),
								notes: notes.trim() || undefined,
							})
						}
						type="button"
					>
						{isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
						Create Request
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

export function IntroductionsPage(props: IntroductionsPageProps) {
	const controller = useIntroductionsPageController(props);

	return (
		<div className="space-y-4">
			{controller.demoMode && (
				<div className="rounded-md border border-amber-400 bg-amber-50 px-4 py-2 text-amber-800 text-sm dark:border-amber-600 dark:bg-amber-950 dark:text-amber-200">
					Demo Mode — all data is isolated from production. No real emails will
					be sent.
				</div>
			)}
			<div className="flex items-center justify-between">
				<div className="flex items-center gap-2">
					<Button
						onClick={() => controller.setOpenOnly(true)}
						type="button"
						variant={controller.openOnly ? "default" : "outline"}
					>
						Open Requests
					</Button>
					<Button
						onClick={() => controller.setOpenOnly(false)}
						type="button"
						variant={controller.openOnly ? "outline" : "default"}
					>
						All Requests
					</Button>
					{controller.demoMode && (
						<Button
							onClick={controller.openDemoRequestDialog}
							type="button"
							variant="outline"
						>
							Create Demo Request
						</Button>
					)}
				</div>
				<div className="flex items-center gap-3">
					{props.canUseDemoMode && (
						<label className="flex cursor-pointer items-center gap-2 text-sm">
							<input
								checked={controller.demoMode}
								className="h-4 w-4"
								onChange={(e) => controller.setDemoMode(e.target.checked)}
								type="checkbox"
							/>
							Demo Mode
						</label>
					)}
					<Button
						onClick={controller.refreshRequests}
						type="button"
						variant="outline"
					>
						<RefreshCw className="mr-2 h-4 w-4" />
						Refresh
					</Button>
				</div>
			</div>

			<RequestsTable
				onSelectRequest={controller.selectRequest}
				requests={controller.requests}
				status={controller.requestsStatus}
			/>

			<RequestDetailDialog
				candidateQuery={controller.candidateQuery}
				canOpenConfirmation={controller.selectedCandidate !== undefined}
				canWriteIntroductions={props.canWriteIntroductions}
				detail={controller.detail}
				internalCandidates={controller.internalCandidates}
				isInternalSearchLoading={controller.isInternalSearchLoading}
				isLoading={controller.isDetailLoading}
				isOpen={controller.isDetailOpen}
				onOpenChange={controller.setIsDetailOpen}
				onOpenConfirmationDialog={controller.openConfirmationDialog}
				onSelectCandidate={controller.selectCandidate}
				selectedCandidateUserId={controller.selectedCandidateUserId}
				setCandidateQuery={controller.setCandidateQuery}
			/>

			<ConfirmIntroductionDialog
				canSendIntro={controller.canSendIntro}
				detail={controller.detail}
				draftData={controller.draftData}
				draftError={controller.draftError}
				editedIntro={controller.editedIntro}
				isDraftLoading={controller.isDraftLoading}
				isOpen={controller.isConfirmOpen}
				isSending={controller.isSending}
				onEditedIntroChange={controller.setEditedIntro}
				onOpenChange={controller.setIsConfirmOpen}
				onRetryDraft={controller.retryDraftGeneration}
				onSendIntroduction={controller.sendIntroduction}
				selectedCandidate={controller.selectedCandidate}
			/>

			{controller.demoMode && (
				<CreateDemoRequestDialog
					demoUsers={controller.demoUsers}
					isOpen={controller.isDemoRequestOpen}
					isSubmitting={controller.isDemoRequestSubmitting}
					onOpenChange={controller.setIsDemoRequestOpen}
					onSubmit={controller.submitDemoRequest}
				/>
			)}
		</div>
	);
}
