import { IntroductionsPageContent } from "@/app/(admin)/admin/introductions/shared/introductions-page-content";
import {
	type IntroductionsSearchParams,
	resolveSearchDataSource,
} from "@/app/(admin)/admin/introductions/shared/resolve-search-data-source";
import { asIntroductionRequestId } from "@/modules/introductions/domain";

interface Params {
	requestId: string;
}

type SearchParams = IntroductionsSearchParams;

export default async function IntroductionRequestDeepLinkPage({
	params,
	searchParams,
}: {
	params: Promise<Params>;
	searchParams: Promise<SearchParams>;
}) {
	const { requestId: requestIdParam } = await params;
	const queryParams = await searchParams;
	const requestId = asIntroductionRequestId(requestIdParam);
	const dataSource = resolveSearchDataSource(queryParams);

	return (
		<IntroductionsPageContent
			dataSource={dataSource}
			openOnly={false}
			requestId={requestId}
		/>
	);
}
