import { IntroductionsPageContent } from "@/app/(admin)/admin/introductions/shared/introductions-page-content";
import {
	type IntroductionsSearchParams,
	resolveSearchDataSource,
} from "@/app/(admin)/admin/introductions/shared/resolve-search-data-source";

interface SearchParams extends IntroductionsSearchParams {
	requestId?: string;
}

export default async function Page({
	searchParams,
}: {
	searchParams: Promise<SearchParams>;
}) {
	const params = await searchParams;
	const dataSource = resolveSearchDataSource(params);

	return (
		<IntroductionsPageContent
			dataSource={dataSource}
			openOnly={true}
			requestId={params.requestId}
		/>
	);
}
