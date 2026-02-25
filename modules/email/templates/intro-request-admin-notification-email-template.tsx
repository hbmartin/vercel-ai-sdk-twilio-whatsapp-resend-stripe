import {
	Body,
	Container,
	Head,
	Heading,
	Html,
	Link,
	Section,
	Tailwind,
	Text,
} from "@react-email/components";
import { emailTailwindConfig } from "./email-tailwind-config";

interface IntroRequestAdminNotificationEmailTemplateProps {
	requesterName: string;
	requesterEmail: string;
	rawMessage: string;
	structuredData: Record<string, unknown>;
	keyAttributes: string[];
	requestUrl: string;
}

function renderStructuredData(structuredData: Record<string, unknown>): string {
	return JSON.stringify(structuredData, null, 2);
}

export function IntroRequestAdminNotificationEmailTemplate(
	params: IntroRequestAdminNotificationEmailTemplateProps,
) {
	return (
		<Html dir="ltr" lang="en">
			<Tailwind config={emailTailwindConfig}>
				<Head />
				<Body className="bg-neutral-dark py-10 font-sans">
					<Container className="mx-auto max-w-[640px] bg-neutral-dark px-10 py-10">
						<Heading className="mb-8 text-neutral-light text-xl">
							New Introduction Request
						</Heading>
						<Section className="mb-6 text-neutral-light text-sm">
							<Text>
								<strong>Requester:</strong> {params.requesterName}
							</Text>
							<Text>
								<strong>Email:</strong> {params.requesterEmail}
							</Text>
							{params.keyAttributes.length > 0 && (
								<Text>
									<strong>Key Profile Attributes:</strong>{" "}
									{params.keyAttributes.join(" | ")}
								</Text>
							)}
						</Section>
						<Section className="mb-6">
							<Text className="mb-2 font-semibold text-neutral-light">
								Raw Message
							</Text>
							<Text className="whitespace-pre-line text-neutral-light">
								{params.rawMessage}
							</Text>
						</Section>
						<Section className="mb-6">
							<Text className="mb-2 font-semibold text-neutral-light">
								Structured Data
							</Text>
							<Text className="whitespace-pre-wrap break-all text-neutral-light">
								{renderStructuredData(params.structuredData)}
							</Text>
						</Section>
						<Section>
							<Text className="text-neutral-light">
								Review request:{" "}
								<Link
									className="text-neutral-light underline"
									href={params.requestUrl}
								>
									{params.requestUrl}
								</Link>
							</Text>
						</Section>
					</Container>
				</Body>
			</Tailwind>
		</Html>
	);
}
