import { getReconcileDeliveryStatusCronEndpoint } from "@/app/composition/whatsapp";

const reconcileDeliveryStatusCronEndpoint =
	getReconcileDeliveryStatusCronEndpoint();

export const GET = reconcileDeliveryStatusCronEndpoint;
