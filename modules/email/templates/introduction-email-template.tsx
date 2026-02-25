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

interface IntroductionEmailTemplateProps {
	recipientName: string;
	otherPersonName: string;
	brandImageUrl?: string | undefined;
	brandHomepageUrl?: string | undefined;
	brandName?: string | undefined;
}

export function IntroductionEmailTemplate({
	recipientName,
	otherPersonName,
	brandImageUrl,
	brandHomepageUrl,
	brandName,
}: IntroductionEmailTemplateProps) {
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
								Exclusive Network Introduction
							</Heading>

							<Text className="mb-6 text-base text-neutral-light leading-6">
								Dear {recipientName} and {otherPersonName},
							</Text>

							<Text className="mb-6 text-base text-neutral-light leading-6">
								I'm honored to facilitate this introduction between two
								distinguished sovereign individuals within our exclusive{" "}
								{brandName} network. This connection represents the caliber of
								meaningful relationships we cultivate among founders, investors,
								and creators designing the future.
							</Text>

							<Section className="mb-8 rounded-lg bg-neutral-dark-surface p-6">
								<Text className="mb-0 text-base text-neutral-light leading-6">
									<span className="font-semibold text-brand">
										Strategic Alignment:
									</span>{" "}
									Investment in {otherPersonName}'s venture aligns with your
									long-term goals and complements your existing portfolio.
								</Text>
							</Section>

							<Text className="mb-6 text-base text-neutral-light leading-6">
								I encourage you both to explore the synergies that define our
								network's value proposition—strategic collaboration, shared
								insights on emerging markets, and co-investment opportunities
								that align with your respective visions for the future.
							</Text>

							<Text className="mb-8 text-base text-neutral-light leading-6">
								Please connect directly at your convenience. Should you require
								additional context or wish to explore further introductions
								within our network, I remain at your service.
							</Text>

							<Text className="mb-2 text-base text-neutral-light leading-6">
								In partnership,
							</Text>
							<Text className="mb-10 font-semibold text-brand text-lg">
								{brandName ? `${brandName} Host` : "The Host"}
							</Text>

							<Hr className="my-10 border-brand" />

							<Section className="text-center">
								<Text className="m-0 mb-4 font-medium text-brand text-sm">
									An exclusive lifestyle platform for founders, investors, and
									creators designing the future.
								</Text>

								{brandHomepageUrl && (
									<Link
										className="mb-4 block text-brand text-sm underline"
										href={brandHomepageUrl}
									>
										{brandHomepageUrl}
									</Link>
								)}

								{brandName && (
									<Text className="m-0 mb-2 text-neutral-light text-xs">
										This introduction is facilitated exclusively through the{" "}
										{brandName} network.
									</Text>
								)}
								<Text className="m-0 mb-2 text-neutral-light text-xs">
									Confidential and proprietary—for sovereign individuals only.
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
