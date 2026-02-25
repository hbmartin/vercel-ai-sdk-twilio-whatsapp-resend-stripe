import {
	Body,
	Container,
	Head,
	Heading,
	Html,
	Preview,
	Section,
	Tailwind,
	Text,
} from "@react-email/components";
import { emailTailwindConfig } from "./email-tailwind-config";

interface TestEmailTemplateProps {
	recipientEmail: string;
	sentAt: Date;
}

export function TestEmailTemplate({
	recipientEmail,
	sentAt,
}: TestEmailTemplateProps) {
	const formattedDate = sentAt.toLocaleString("en-US", {
		dateStyle: "full",
		timeStyle: "short",
	});

	return (
		<Html>
			<Tailwind config={emailTailwindConfig}>
				<Head />
				<Preview>Test email from Admin Panel</Preview>
				<Body className="bg-neutral-dark py-10 font-sans">
					<Container className="mx-auto max-w-[600px] bg-neutral-dark px-10 py-10">
						<Heading className="mb-8 text-center font-bold text-2xl text-neutral-light">
							Test Email
						</Heading>
						<Section className="mb-8 rounded-lg bg-neutral-dark-surface p-6">
							<Text className="mb-4 text-base text-neutral-light leading-6">
								This is a test email sent from the admin panel.
							</Text>
							<Text className="mb-4 text-base text-neutral-light leading-6">
								<strong>Recipient:</strong> {recipientEmail}
							</Text>
							<Text className="mb-0 text-base text-neutral-light leading-6">
								<strong>Sent at:</strong> {formattedDate}
							</Text>
						</Section>
						<Text className="mx-10 mt-10 text-center text-brand text-sm">
							If you received this email, the email integration is working
							correctly.
						</Text>
					</Container>
				</Body>
			</Tailwind>
		</Html>
	);
}
