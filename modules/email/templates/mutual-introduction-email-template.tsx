import { Body, Container, Head, Html, Text } from "@react-email/components";

interface MutualIntroductionEmailTemplateProps {
	body: string;
}

export function MutualIntroductionEmailTemplate(
	params: MutualIntroductionEmailTemplateProps,
) {
	return (
		<Html dir="ltr" lang="en">
			<Head />
			<Body style={{ fontFamily: "sans-serif", padding: "24px" }}>
				<Container style={{ maxWidth: "640px", margin: "0 auto" }}>
					<Text style={{ whiteSpace: "pre-line", lineHeight: "1.5" }}>
						{params.body}
					</Text>
				</Container>
			</Body>
		</Html>
	);
}
