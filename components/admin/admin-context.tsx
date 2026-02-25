"use client";

import { createContext, useContext } from "react";
import type { AvailableSections } from "./types";

export interface AdminPermissions {
	canEditUsers: boolean;
	canManageAccess: boolean;
	canWriteMessages: boolean;
	canWriteEvents: boolean;
	canWriteTemplates: boolean;
	canWriteInvites: boolean;
	availableSections: AvailableSections | undefined;
	userEmail: string | undefined;
}

const defaultPermissions: AdminPermissions = {
	canEditUsers: false,
	canManageAccess: false,
	canWriteMessages: false,
	canWriteEvents: false,
	canWriteTemplates: false,
	canWriteInvites: false,
	availableSections: undefined,
	userEmail: undefined,
};

export const AdminContext = createContext<AdminPermissions>(defaultPermissions);

export function useAdminContext() {
	return useContext(AdminContext);
}

interface AdminProviderProps {
	initialPermissions?: AdminPermissions | undefined;
	children: React.ReactNode;
}

export function AdminProvider({
	initialPermissions,
	children,
}: AdminProviderProps) {
	const value = initialPermissions ?? defaultPermissions;
	return (
		<AdminContext.Provider value={value}>{children}</AdminContext.Provider>
	);
}
