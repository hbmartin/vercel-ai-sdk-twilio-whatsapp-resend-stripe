import {
	Body,
	Button,
	Container,
	Head,
	Heading,
	Hr,
	Html,
	Img,
	Link,
	Preview,
	Section,
	Tailwind,
	Text,
} from "@react-email/components";
import { emailTailwindConfig } from "./email-tailwind-config";

interface InviteEmailTemplateProps {
	recipientName?: string | undefined;
	whatsappUrl: string;
	whatsappQrCodeUrl?: string | undefined;
	expiresAt: Date;
	avatarName: string;
	brandImageUrl?: string | undefined;
	brandHomepageUrl?: string | undefined;
	brandName?: string | undefined;
}

export function InviteEmailTemplate({
	recipientName,
	whatsappUrl,
	whatsappQrCodeUrl,
	expiresAt,
	avatarName,
	brandImageUrl,
	brandHomepageUrl,
	brandName,
}: InviteEmailTemplateProps) {
	const greeting = recipientName ? `Hi ${recipientName},` : "Hello,";
	const previewText = brandName
		? `${brandName} invitation: connect with ${avatarName} on WhatsApp`
		: `Invitation: connect with ${avatarName} on WhatsApp`;
	const logoAltText = brandName ? `${brandName} logo` : "Brand logo";
	const formattedExpiry = expiresAt.toLocaleString("en-US", {
		dateStyle: "long",
		timeStyle: "short",
		timeZone: "UTC",
	});

	return (
		<Html dir="ltr" lang="en">
			<Tailwind config={emailTailwindConfig}>
				<Head />
				<Preview>{previewText}</Preview>
				<Body className="bg-neutral-dark py-10 font-sans">
					<Container className="mx-auto max-w-[600px] bg-neutral-dark px-10 py-10">
						{brandImageUrl ? (
							<Section className="mb-10 text-center">
								<Img
									alt={logoAltText}
									className="mx-auto h-auto w-full max-w-[200px] object-cover"
									src={brandImageUrl}
								/>
							</Section>
						) : null}

						<Section>
							<Heading className="mb-8 text-center font-bold text-3xl text-neutral-light leading-9">
								You're Invited
							</Heading>

							<Text className="mb-6 text-base text-neutral-light leading-6">
								{greeting}
							</Text>

							<Text className="mb-6 text-base text-neutral-light leading-6">
								I’m {avatarName}, your Sovereign Lifestyle concierge. I’m
								excited to let you know that you've been approved for the{" "}
								{brandName} founding cohort!
							</Text>

							<Text className="mb-6 text-base text-neutral-light leading-6">
								Your next step is to meet me on WhatsApp so we can get to know
								each other. Once I learn a bit about your interests and goals,
								I’ll curate introductions, dinners, events, and investment
								opportunities just for you.
							</Text>

							<Section className="mb-8 rounded-lg bg-neutral-dark-surface p-6 text-center">
								<Text className="mb-4 font-semibold text-base text-brand">
									Chat with me here:
								</Text>
								{whatsappQrCodeUrl ? (
									<Img
										alt="WhatsApp QR Code"
										className="mx-auto mb-4 h-auto w-full max-w-[200px]"
										src={whatsappQrCodeUrl}
									/>
								) : null}
								<Button
									className="rounded-md bg-brand px-8 py-4 font-semibold text-base text-brand-foreground"
									href={whatsappUrl}
									type="button"
								>
									Open WhatsApp
								</Button>
							</Section>

							<Text className="mb-8 text-base text-neutral-light leading-6">
								This invitation link is reserved for you and expires on{" "}
								{formattedExpiry} (UTC).
							</Text>

							<Text className="mb-8 text-base text-neutral-light leading-6">
								If the button above does not open, copy and paste this link into
								your browser:{" "}
								<Link className="text-brand underline" href={whatsappUrl}>
									{whatsappUrl}
								</Link>
							</Text>

							{brandName && (
								<Text className="mb-10 font-semibold text-brand text-lg">
									— {avatarName}
								</Text>
							)}

							<Hr className="my-10 border-brand" />

							<Section className="text-center">
								<Text className="m-0 mb-4 text-neutral-light text-xs">
									You are receiving this email because a membership invitation
									was requested for this address.
								</Text>
								{brandHomepageUrl ? (
									<Link
										className="mb-4 block text-brand text-sm underline"
										href={brandHomepageUrl}
									>
										{brandHomepageUrl}
									</Link>
								) : null}

								{brandName && (
									<Text className="m-0 text-neutral-light text-xs">
										&copy; {new Date().getFullYear()} {brandName}. All rights
										reserved.
									</Text>
								)}
							</Section>
						</Section>
					</Container>
				</Body>
			</Tailwind>
		</Html>
	);
}
