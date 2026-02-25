"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { updateUserPermissions } from "@/app/admin/actions/access";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
	getPermissionResource,
	isValidPermissionKey,
	PERMISSION_IMPLIES,
	PERMISSION_KEYS,
	PERMISSION_RESOURCES,
	type PermissionKey,
	type PermissionResource,
} from "@/modules/admin/domain";
import { createRecord } from "@/modules/kernel/utils/record";
import { useAdminContext } from "../admin-context";

interface PermissionEditorDialogProps {
	user: {
		id: string;
		email: string;
		permissions: string[];
	};
	open: boolean;
	onClose: () => void;
}

const PERMISSION_LABELS: Record<PermissionKey, string> = {
	[PERMISSION_KEYS.ACCESS_READ]: "View Access Control",
	[PERMISSION_KEYS.ACCESS_WRITE]: "Grant / Revoke Permissions",
	[PERMISSION_KEYS.AUDIT_READ]: "View Audit Log",
	[PERMISSION_KEYS.INTRODUCTIONS_READ]: "View Introductions",
	[PERMISSION_KEYS.INTRODUCTIONS_WRITE]: "Send Introductions",
	[PERMISSION_KEYS.INVITES_READ]: "View Invites",
	[PERMISSION_KEYS.INVITES_WRITE]: "Manage Invites",
	[PERMISSION_KEYS.MESSAGES_READ]: "View User Messages",
	[PERMISSION_KEYS.MESSAGES_WRITE]: "Send Messages",
	[PERMISSION_KEYS.EVENTS_READ]: "View Events",
	[PERMISSION_KEYS.EVENTS_WRITE]: "Manage Events",
	[PERMISSION_KEYS.SUBSCRIPTIONS_READ]: "View Subscriptions",
	[PERMISSION_KEYS.TEMPLATES_READ]: "View Templates",
	[PERMISSION_KEYS.TEMPLATES_WRITE]: "Manage Templates",
	[PERMISSION_KEYS.USERS_READ]: "View Users",
	[PERMISSION_KEYS.USERS_WRITE]: "Edit Users",
};

const CATEGORY_LABELS: Record<PermissionResource, string> = {
	access: "Access Control",
	audit: "Audit",
	introductions: "Introductions",
	invites: "Invites",
	messages: "Messages",
	events: "Events",
	subscriptions: "Subscriptions",
	templates: "Templates",
	users: "Users",
};

const ALL_PERMISSIONS = Object.values(PERMISSION_KEYS);

const GROUPED_PERMISSIONS: Record<PermissionResource, PermissionKey[]> =
	createRecord(PERMISSION_RESOURCES, (resource) =>
		ALL_PERMISSIONS.filter(
			(perm) => getPermissionResource(perm) === resource,
		).sort(),
	);

export function PermissionEditorDialog({
	user,
	open,
	onClose,
}: PermissionEditorDialogProps) {
	const router = useRouter();
	const { canManageAccess } = useAdminContext();

	const [selectedPermissions, setSelectedPermissions] = useState<Set<string>>(
		new Set(user.permissions),
	);
	const [isSaving, setIsSaving] = useState(false);
	const [showConfirmDialog, setShowConfirmDialog] = useState(false);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);

	// Reset state when permissions are updated (e.g., after router.refresh() or switching users)
	useEffect(() => {
		setSelectedPermissions(new Set(user.permissions));
		setErrorMessage(null);
	}, [user.permissions]);

	const originalPermissions = useMemo(
		() => new Set(user.permissions),
		[user.permissions],
	);

	const diff = useMemo(() => {
		const grants: PermissionKey[] = [];
		const revokes: PermissionKey[] = [];

		for (const perm of ALL_PERMISSIONS) {
			const wasSelected = originalPermissions.has(perm);
			const isSelected = selectedPermissions.has(perm);

			if (!wasSelected && isSelected) {
				grants.push(perm);
			} else if (wasSelected && !isSelected) {
				revokes.push(perm);
			}
		}

		return { grants, revokes };
	}, [selectedPermissions, originalPermissions]);

	const hasChanges = diff.grants.length > 0 || diff.revokes.length > 0;

	const handleCheckboxChange = (
		permissionKey: PermissionKey,
		checked: boolean,
	) => {
		const newSet = new Set(selectedPermissions);

		if (checked) {
			newSet.add(permissionKey);
			const implied = PERMISSION_IMPLIES[permissionKey] ?? [];
			for (const impliedPerm of implied) {
				newSet.add(impliedPerm);
			}
		} else {
			newSet.delete(permissionKey);
		}

		setSelectedPermissions(newSet);
	};

	const impliedPermissions = useMemo(() => {
		const implied = new Set<PermissionKey>();
		for (const perm of selectedPermissions) {
			if (!isValidPermissionKey(perm)) {
				continue;
			}
			const impliedByThis = PERMISSION_IMPLIES[perm] ?? [];
			for (const impliedPerm of impliedByThis) {
				implied.add(impliedPerm);
			}
		}
		return implied;
	}, [selectedPermissions]);

	const isImpliedBySelected = (permissionKey: PermissionKey): boolean =>
		impliedPermissions.has(permissionKey);

	const handleSave = async () => {
		setShowConfirmDialog(false);
		setIsSaving(true);
		setErrorMessage(null);

		try {
			const result = await updateUserPermissions({
				targetUserId: user.id,
				toGrant: diff.grants,
				toRevoke: diff.revokes,
			});

			if (result.success) {
				toast({ type: "success", description: "Changes saved" });
				router.refresh();
				onClose();
			} else {
				setErrorMessage(result.error);
				toast({ type: "error", description: result.error });
				router.refresh();
			}
		} catch (error) {
			const message =
				error instanceof Error
					? error.message
					: "Something went wrong. Please try again.";
			setErrorMessage(message);
			toast({ type: "error", description: message });
			router.refresh();
		} finally {
			setIsSaving(false);
		}
	};

	return (
		<>
			<Dialog onOpenChange={(isOpen) => !isOpen && onClose()} open={open}>
				<DialogContent className="sm:max-w-md">
					<DialogHeader>
						<DialogTitle>Permissions: {user.email}</DialogTitle>
						<DialogDescription>
							{canManageAccess
								? "Select which permissions this user should have."
								: "You can view but not edit permissions."}
						</DialogDescription>
					</DialogHeader>

					<div className="space-y-4 py-4">
						{PERMISSION_RESOURCES.map((resource) => (
							<div className="space-y-3" key={resource}>
								<p className="font-medium text-muted-foreground text-sm">
									{CATEGORY_LABELS[resource]}
								</p>
								{GROUPED_PERMISSIONS[resource].map((perm) => {
									const isChecked = selectedPermissions.has(perm);
									const isImplied = isImpliedBySelected(perm);
									const isDisabled = !canManageAccess || isImplied;

									return (
										<div className="flex items-center space-x-2" key={perm}>
											<Checkbox
												checked={isChecked || isImplied}
												disabled={isDisabled}
												id={perm}
												onCheckedChange={(checked) =>
													handleCheckboxChange(perm, checked === true)
												}
											/>
											<Label
												className={isDisabled ? "text-muted-foreground" : ""}
												htmlFor={perm}
											>
												{PERMISSION_LABELS[perm]}
												{isImplied && (
													<span className="ml-2 text-muted-foreground text-xs">
														(implied)
													</span>
												)}
											</Label>
										</div>
									);
								})}
							</div>
						))}

						{errorMessage && (
							<div className="rounded-md bg-destructive/10 p-3 text-destructive text-sm">
								{errorMessage}
							</div>
						)}
					</div>

					<DialogFooter>
						<Button
							disabled={isSaving}
							onClick={onClose}
							type="button"
							variant="outline"
						>
							Cancel
						</Button>
						{canManageAccess && (
							<Button
								disabled={!hasChanges || isSaving}
								onClick={() => setShowConfirmDialog(true)}
								type="button"
							>
								{isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
								Save
							</Button>
						)}
					</DialogFooter>
				</DialogContent>
			</Dialog>

			<AlertDialog onOpenChange={setShowConfirmDialog} open={showConfirmDialog}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Confirm Permission Changes</AlertDialogTitle>
						<AlertDialogDescription asChild>
							<div className="space-y-3">
								{diff.grants.length > 0 && (
									<div>
										<p className="mb-1 font-medium text-sm">Granting:</p>
										<div className="flex flex-wrap gap-1">
											{diff.grants.map((perm) => (
												<Badge key={perm} variant="default">
													{PERMISSION_LABELS[perm]}
												</Badge>
											))}
										</div>
									</div>
								)}
								{diff.revokes.length > 0 && (
									<div>
										<p className="mb-1 font-medium text-sm">Revoking:</p>
										<div className="flex flex-wrap gap-1">
											{diff.revokes.map((perm) => (
												<Badge key={perm} variant="destructive">
													{PERMISSION_LABELS[perm]}
												</Badge>
											))}
										</div>
									</div>
								)}
							</div>
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel type="button">Cancel</AlertDialogCancel>
						<AlertDialogAction onClick={handleSave} type="button">
							Confirm
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}
