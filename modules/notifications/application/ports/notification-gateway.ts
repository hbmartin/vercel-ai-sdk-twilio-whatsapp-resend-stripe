export interface AdminAlertParams {
	title: string;
	message: string;
}

export interface NotificationGateway {
	sendAdminAlert(params: AdminAlertParams): Promise<void>;
}
