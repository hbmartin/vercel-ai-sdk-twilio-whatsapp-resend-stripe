"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import {
	type Dispatch,
	type SetStateAction,
	useEffect,
	useMemo,
	useState,
	useTransition,
} from "react";
import { resetUserPassword, updateUser } from "@/app/admin/actions/users";
import { toast } from "@/components/toast";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
import { Label } from "@/components/ui/label";
import { type NormalizedEmail, normalizedEmailSchema } from "@/modules/kernel";
import {
	asUserId,
	type E164PhoneNumber,
	e164PhoneNumberSchema,
	userNameSchema,
} from "@/modules/kernel/domain";
import type { UserKind } from "@/modules/users";
import type { ExternalServiceId } from "@/modules/users/domain/external-service";

interface EditUserDialogProps {
	user: {
		id: string;
		name: string;
		email: NormalizedEmail;
		phone: E164PhoneNumber;
		kind: UserKind;
		externalSource?: ExternalServiceId;
		externalRef?: string;
	};
	open: boolean;
	onClose: () => void;
}

interface FormState {
	name: string;
	email: string;
	phone: string;
}

function useResetFormStateOnOpen(params: {
	open: boolean;
	userId: string;
	userName: string;
	userEmail: NormalizedEmail;
	userPhone: E164PhoneNumber;
	setFormState: Dispatch<SetStateAction<FormState>>;
	setNewPassword: Dispatch<SetStateAction<string | null>>;
	setSyncWarning: Dispatch<SetStateAction<string | null>>;
}) {
	const {
		open,
		userId: resetKey,
		userName,
		userEmail,
		userPhone,
		setFormState,
		setNewPassword,
		setSyncWarning,
	} = params;

	useEffect(() => {
		if (!open) {
			return;
		}
		if (!resetKey) {
			return;
		}
		setFormState({
			name: userName,
			email: userEmail,
			phone: userPhone,
		});
		setNewPassword(null);
		setSyncWarning(null);
	}, [
		open,
		resetKey,
		userName,
		userEmail,
		userPhone,
		setFormState,
		setNewPassword,
		setSyncWarning,
	]);
}

function ExternalIdentityFields({
	user,
}: {
	user: EditUserDialogProps["user"];
}) {
	if (user.kind !== "external") {
		return null;
	}

	return (
		<div className="space-y-2">
			<Label htmlFor="external-ref">External Reference</Label>
			<Input
				disabled
				id="external-ref"
				type="text"
				value={user.externalRef ?? "—"}
			/>
			<Label htmlFor="external-source">External Source</Label>
			<Input
				disabled
				id="external-source"
				type="text"
				value={user.externalSource ?? "—"}
			/>
		</div>
	);
}

function NewPasswordNotice({ newPassword }: { newPassword: string | null }) {
	if (!newPassword) {
		return null;
	}

	return (
		<div className="rounded-md bg-muted p-3">
			<p className="mb-1 font-medium text-sm">New Password:</p>
			<code className="block break-all rounded bg-background p-2 font-mono text-sm">
				{newPassword}
			</code>
			<p className="mt-2 text-muted-foreground text-xs">
				Copy this password now. It will not be shown again.
			</p>
		</div>
	);
}

function SyncWarningNotice({ syncWarning }: { syncWarning: string | null }) {
	if (!syncWarning) {
		return null;
	}

	return (
		<div className="rounded-md border border-destructive bg-destructive/10 p-3">
			<p className="mb-1 font-medium text-destructive text-sm">Sync Warning</p>
			<p className="text-destructive text-sm">{syncWarning}</p>
			<p className="mt-2 text-muted-foreground text-xs">
				Changes were saved locally but external sync failed. Please acknowledge
				this warning before closing.
			</p>
		</div>
	);
}

interface EditUserFooterProps {
	syncWarning: string | null;
	onClose: () => void;
	hasChanges: boolean;
	isValid: boolean;
	isSaving: boolean;
	isResetting: boolean;
	onShowResetConfirm: () => void;
}

function EditUserFooter({
	syncWarning,
	onClose,
	hasChanges,
	isValid,
	isSaving,
	isResetting,
	onShowResetConfirm,
}: EditUserFooterProps) {
	if (syncWarning) {
		return (
			<DialogFooter className="flex-col gap-2 sm:flex-col">
				<div className="flex w-full justify-end gap-2">
					<Button onClick={onClose} type="button" variant="outline">
						Acknowledge & Close
					</Button>
				</div>
			</DialogFooter>
		);
	}

	return (
		<DialogFooter className="flex-col gap-2 sm:flex-col">
			<div className="flex w-full justify-end gap-2">
				<Button
					disabled={isSaving}
					onClick={onClose}
					type="button"
					variant="outline"
				>
					Cancel
				</Button>
				<Button disabled={!(hasChanges && isValid) || isSaving} type="submit">
					{isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
					Save
				</Button>
			</div>
			<div className="flex w-full justify-start border-t pt-4">
				<Button
					disabled={isResetting}
					onClick={onShowResetConfirm}
					type="button"
					variant="destructive"
				>
					{isResetting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
					Reset Password
				</Button>
			</div>
		</DialogFooter>
	);
}

export function EditUserDialog({ user, open, onClose }: EditUserDialogProps) {
	const router = useRouter();
	const {
		id: userId,
		name: userName,
		email: userEmail,
		phone: userPhone,
	} = user;
	const [formState, setFormState] = useState<FormState>({
		name: userName,
		email: userEmail,
		phone: userPhone,
	});
	const [isSaving, startSaveTransition] = useTransition();
	const [isResetting, startResetTransition] = useTransition();
	const [showResetConfirm, setShowResetConfirm] = useState(false);
	const [newPassword, setNewPassword] = useState<string | null>(null);
	const [syncWarning, setSyncWarning] = useState<string | null>(null);

	useResetFormStateOnOpen({
		open,
		userId,
		userName,
		userEmail,
		userPhone,
		setFormState,
		setNewPassword,
		setSyncWarning,
	});

	const nameValidation = useMemo(
		() => userNameSchema.safeParse(formState.name),
		[formState.name],
	);
	const emailValidation = useMemo(
		() => normalizedEmailSchema.safeParse(formState.email),
		[formState.email],
	);
	const phoneValidation = useMemo(
		() => e164PhoneNumberSchema.safeParse(formState.phone),
		[formState.phone],
	);

	const nameError = nameValidation.success
		? undefined
		: nameValidation.error.issues[0]?.message;
	const emailError = emailValidation.success
		? undefined
		: emailValidation.error.issues[0]?.message;
	const phoneError = phoneValidation.success
		? undefined
		: phoneValidation.error.issues[0]?.message;

	const hasChanges =
		formState.name !== userName ||
		formState.email !== userEmail ||
		formState.phone !== userPhone;
	const isValid =
		nameValidation.success &&
		emailValidation.success &&
		phoneValidation.success;

	const handleSave = (e: React.FormEvent) => {
		e.preventDefault();
		if (!hasChanges) {
			return;
		}
		if (!nameValidation.success) {
			return;
		}
		if (!emailValidation.success) {
			return;
		}
		if (!phoneValidation.success) {
			return;
		}

		const parsedName = nameValidation.data;
		const parsedEmail = emailValidation.data;
		const parsedPhone = phoneValidation.data;

		startSaveTransition(async () => {
			const result = await updateUser({
				id: asUserId(userId),
				name: parsedName,
				email: parsedEmail,
				phone: parsedPhone,
			});

			if (!result.success) {
				toast({
					type: "error",
					description: result.error || "Failed to update user",
				});
				return;
			}

			if (result.syncWarning) {
				setSyncWarning(result.syncWarning);
				router.refresh();
			} else {
				toast({ type: "success", description: "Changes saved" });
				router.refresh();
				onClose();
			}
		});
	};

	const handleResetPassword = () => {
		setShowResetConfirm(false);
		startResetTransition(async () => {
			const result = await resetUserPassword(asUserId(userId));

			if (!result.success) {
				toast({
					type: "error",
					description: result.error || "Failed to reset password",
				});
				return;
			}

			setNewPassword(result.newPassword);
			toast({ type: "success", description: "Password has been reset" });
		});
	};

	return (
		<>
			<Dialog onOpenChange={(isOpen) => !isOpen && onClose()} open={open}>
				<DialogContent className="sm:max-w-md">
					<DialogHeader>
						<DialogTitle>Edit User: {userEmail}</DialogTitle>
						<DialogDescription>
							Update user information below.
						</DialogDescription>
					</DialogHeader>

					<form onSubmit={handleSave}>
						<div className="space-y-4 py-4">
							<div className="space-y-2">
								<Label htmlFor="name">Name</Label>
								<Input
									id="name"
									onChange={(e) =>
										setFormState((prev) => ({ ...prev, name: e.target.value }))
									}
									type="text"
									value={formState.name}
								/>
								{nameError && (
									<p className="text-destructive text-sm">{nameError}</p>
								)}
							</div>
							<div className="space-y-2">
								<Label htmlFor="email">Email</Label>
								<Input
									id="email"
									onChange={(e) =>
										setFormState((prev) => ({ ...prev, email: e.target.value }))
									}
									type="email"
									value={formState.email}
								/>
								{emailError && (
									<p className="text-destructive text-sm">{emailError}</p>
								)}
							</div>
							<div className="space-y-2">
								<Label htmlFor="phone">Phone</Label>
								<Input
									id="phone"
									onChange={(e) =>
										setFormState((prev) => ({ ...prev, phone: e.target.value }))
									}
									placeholder="+14155551234"
									type="tel"
									value={formState.phone}
								/>
								{phoneError && (
									<p className="text-destructive text-sm">{phoneError}</p>
								)}
							</div>

							<ExternalIdentityFields user={user} />

							<NewPasswordNotice newPassword={newPassword} />

							<SyncWarningNotice syncWarning={syncWarning} />
						</div>

						<EditUserFooter
							hasChanges={hasChanges}
							isResetting={isResetting}
							isSaving={isSaving}
							isValid={isValid}
							onClose={onClose}
							onShowResetConfirm={() => setShowResetConfirm(true)}
							syncWarning={syncWarning}
						/>
					</form>
				</DialogContent>
			</Dialog>

			<AlertDialog onOpenChange={setShowResetConfirm} open={showResetConfirm}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Reset Password?</AlertDialogTitle>
						<AlertDialogDescription>
							This will generate a new random password for this user. The
							current password will no longer work.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>Cancel</AlertDialogCancel>
						<AlertDialogAction onClick={handleResetPassword}>
							Reset Password
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}
