import {
	Body,
	Container,
	Head,
	Heading,
	Hr,
	Html,
	Img,
	Link,
	Section,
	Tailwind,
	Text,
} from "@react-email/components";
import { emailTailwindConfig } from "./email-tailwind-config";

interface WelcomeEmailTemplateProps {
	recipientName: string;
	tierName: string;
	whatsappQrCodeUrl?: string | undefined;
	whatsappUrl: string;
	brandImageUrl?: string | undefined;
	brandHomepageUrl?: string | undefined;
	brandName?: string | undefined;
}

export function WelcomeEmailTemplate({
	recipientName,
	tierName,
	whatsappQrCodeUrl,
	whatsappUrl,
	brandImageUrl,
	brandHomepageUrl,
	brandName,
}: WelcomeEmailTemplateProps) {
	return (
		<Html dir="ltr" lang="en">
			<Tailwind config={emailTailwindConfig}>
				<Head />
				<Body className="bg-neutral-dark py-10 font-sans">
					<Container className="mx-auto max-w-[600px] bg-neutral-dark px-10 py-10">
						{brandImageUrl ? (
							<Section className="mb-10 text-center">
								<Img
									alt={`${brandName} Logo`}
									className="mx-auto h-auto w-full max-w-[200px] object-cover"
									src={brandImageUrl}
								/>
							</Section>
						) : null}

						<Section>
							<Heading className="mb-8 text-center font-bold text-3xl text-neutral-light leading-9">
								Welcome to {tierName}
							</Heading>

							<Text className="mb-6 text-base text-neutral-light leading-6">
								Dear {recipientName},
							</Text>

							<Text className="mb-6 text-base text-neutral-light leading-6">
								Your membership is now active. Welcome to an exclusive community
								of founders, investors, and creators designing the future.
							</Text>

							<Section className="mb-8 rounded-lg bg-neutral-dark-surface p-6 text-center">
								<Text className="mb-4 font-semibold text-base text-brand">
									Connect with us on WhatsApp
								</Text>
								<Text className="mb-4 text-neutral-light text-sm">
									{whatsappQrCodeUrl
										? "Scan the QR code below or click the link to start a conversation"
										: "Click the link below to start a conversation"}
								</Text>
								{whatsappQrCodeUrl ? (
									<Img
										alt="WhatsApp QR Code"
										className="mx-auto mb-4 h-auto w-full max-w-[200px]"
										src={whatsappQrCodeUrl}
									/>
								) : null}
								<Link
									className="text-brand text-sm underline"
									href={whatsappUrl}
								>
									Open WhatsApp
								</Link>
							</Section>

							<Text className="mb-6 text-base text-neutral-light leading-6">
								As a member, you now have access to curated introductions,
								exclusive events, and a network of like-minded individuals
								committed to building the future.
							</Text>

							<Text className="mb-8 text-base text-neutral-light leading-6">
								We look forward to connecting you with opportunities that align
								with your vision.
							</Text>
							<Text className="mb-2 text-base text-neutral-light leading-6">
								In partnership,
							</Text>
							{brandName && (
								<Text className="mb-10 font-semibold text-brand text-lg">
									The {brandName} Team
								</Text>
							)}
							<Hr className="my-10 border-brand" />

							<Section className="text-center">
								<Text className="m-0 mb-4 font-medium text-brand text-sm">
									An exclusive lifestyle platform for founders, investors, and
									creators designing the future.
								</Text>

								{brandHomepageUrl ? (
									<Link
										className="mb-4 block text-brand text-sm underline"
										href={brandHomepageUrl}
									>
										{brandHomepageUrl}
									</Link>
								) : null}

								<Text className="m-0 mb-2 text-neutral-light text-xs">
									You are receiving this email because you recently completed
									membership checkout.
								</Text>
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
