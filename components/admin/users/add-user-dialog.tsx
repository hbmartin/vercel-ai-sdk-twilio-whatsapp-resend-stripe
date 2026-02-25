"use client";

import { Loader2 } from "lucide-react";
import Form from "next/form";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { type AddUserActionState, addUser } from "@/app/admin/actions";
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
import { Label } from "@/components/ui/label";
import { normalizedEmailSchema } from "@/modules/kernel";
import { e164PhoneNumberSchema } from "@/modules/kernel/domain";

const passwordSchema = z
	.string()
	.min(6, "Password must be at least 6 characters");
const nameSchema = z.string().trim().min(1, "Name is required");

interface AddUserDialogProps {
	open: boolean;
	onClose: () => void;
}

const initialState: AddUserActionState = {
	status: "idle",
};

const STATUS_TOAST_CONFIG: Record<
	Exclude<AddUserActionState["status"], "idle" | "success">,
	string
> = {
	user_exists: "That email is already registered.",
	phone_exists: "That phone number is already registered.",
	invalid_data:
		"Provide a name, valid email, password (6+ chars), and phone in E.164 format.",
	failed: "We couldn't create the user. Try again.",
	forbidden: "You are not allowed to perform this action.",
};

export function AddUserDialog({ open, onClose }: AddUserDialogProps) {
	const router = useRouter();
	const [name, setName] = useState("");
	const [email, setEmail] = useState("");
	const [phone, setPhone] = useState("");
	const [password, setPassword] = useState("");
	const [state, formAction, isPending] = useActionState<
		AddUserActionState,
		FormData
	>(addUser, initialState);
	const { status, timestamp } = state;

	const emailValidation = useMemo(
		() => (email ? normalizedEmailSchema.safeParse(email) : undefined),
		[email],
	);
	const nameValidation = useMemo(
		() => (name ? nameSchema.safeParse(name) : undefined),
		[name],
	);
	const phoneValidation = useMemo(
		() => (phone ? e164PhoneNumberSchema.safeParse(phone) : undefined),
		[phone],
	);
	const passwordValidation = useMemo(
		() => (password ? passwordSchema.safeParse(password) : undefined),
		[password],
	);

	type SafeParseResult =
		| { success: true; data: unknown }
		| { success: false; error: { issues: { message: string }[] } };
	const getValidationError = (validation: SafeParseResult | undefined) =>
		validation && !validation.success
			? validation.error.issues[0]?.message
			: undefined;

	const emailError = getValidationError(emailValidation);
	const nameError = getValidationError(nameValidation);
	const phoneError = getValidationError(phoneValidation);
	const passwordError = getValidationError(passwordValidation);

	const isValid =
		nameValidation?.success &&
		emailValidation?.success &&
		phoneValidation?.success &&
		passwordValidation?.success;

	// Keep a ref to the latest onClose to avoid stale closures in effects
	const onCloseRef = useRef(onClose);
	useEffect(() => {
		onCloseRef.current = onClose;
	}, [onClose]);

	useEffect(() => {
		if (status === "idle" || timestamp === undefined) {
			return;
		}

		if (status === "success") {
			toast({ type: "success", description: "User was created successfully." });
			router.refresh();
			onCloseRef.current();
			setName("");
			setEmail("");
			setPhone("");
			setPassword("");
			return;
		}

		const errorMessage = STATUS_TOAST_CONFIG[status];
		if (errorMessage) {
			toast({ type: "error", description: errorMessage });
		}
	}, [router, status, timestamp]);

	const handleClose = () => {
		setName("");
		setEmail("");
		setPhone("");
		setPassword("");
		onClose();
	};

	return (
		<Dialog onOpenChange={(isOpen) => !isOpen && handleClose()} open={open}>
			<DialogContent className="sm:max-w-md">
				<DialogHeader>
					<DialogTitle>Add User</DialogTitle>
					<DialogDescription>Create a new user account.</DialogDescription>
				</DialogHeader>

				<Form
					action={formAction}
					className="space-y-4"
					onSubmit={(e) => {
						if (!isValid || isPending) {
							e.preventDefault();
						}
					}}
				>
					<div className="space-y-2">
						<Label htmlFor="add-name">Name</Label>
						<Input
							autoComplete="name"
							id="add-name"
							name="name"
							onChange={(e) => setName(e.target.value)}
							placeholder="Jane Doe"
							required
							type="text"
							value={name}
						/>
						{nameError && (
							<p className="text-destructive text-sm">{nameError}</p>
						)}
					</div>

					<div className="space-y-2">
						<Label htmlFor="add-email">Email Address</Label>
						<Input
							autoComplete="email"
							id="add-email"
							name="email"
							onChange={(e) => setEmail(e.target.value)}
							placeholder="user@example.com"
							required
							type="email"
							value={email}
						/>
						{emailError && (
							<p className="text-destructive text-sm">{emailError}</p>
						)}
					</div>

					<div className="space-y-2">
						<Label htmlFor="add-phone">Phone Number (E.164 format)</Label>
						<Input
							id="add-phone"
							inputMode="tel"
							name="phone"
							onChange={(e) => setPhone(e.target.value)}
							placeholder="+14155551234"
							required
							title="E.164 format: +14155551234"
							type="tel"
							value={phone}
						/>
						{phoneError && (
							<p className="text-destructive text-sm">{phoneError}</p>
						)}
					</div>

					<div className="space-y-2">
						<Label htmlFor="add-password">Password</Label>
						<Input
							id="add-password"
							minLength={6}
							name="password"
							onChange={(e) => setPassword(e.target.value)}
							required
							type="password"
							value={password}
						/>
						{passwordError && (
							<p className="text-destructive text-sm">{passwordError}</p>
						)}
					</div>

					<DialogFooter>
						<Button
							disabled={isPending}
							onClick={handleClose}
							type="button"
							variant="outline"
						>
							Cancel
						</Button>
						<Button disabled={!isValid || isPending} type="submit">
							{isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
							Add User
						</Button>
					</DialogFooter>
				</Form>
			</DialogContent>
		</Dialog>
	);
}
