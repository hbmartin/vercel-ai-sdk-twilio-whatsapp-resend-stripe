import { getProcessFollowUpsCronEndpoint } from "@/app/composition/consent-workflows";

const processFollowUpsCronEndpoint = getProcessFollowUpsCronEndpoint();

export const GET = processFollowUpsCronEndpoint;
