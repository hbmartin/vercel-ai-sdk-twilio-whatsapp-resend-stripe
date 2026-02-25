import {
	Body,
	Container,
	Head,
	Html,
	Link,
	Tailwind,
	Text,
} from "@react-email/components";
import { emailTailwindConfig } from "./email-tailwind-config";

export function TotpEnrollmentEmailTemplate(params: { enrollmentUrl: string }) {
	return (
		<Html>
			<Tailwind config={emailTailwindConfig}>
				<Head />
				<Body className="bg-neutral-dark py-10 font-sans">
					<Container className="mx-auto max-w-[600px] bg-neutral-dark px-10 py-10">
						<Text className="text-neutral-light">
							You must enable authenticator app TOTP before signing in.
						</Text>
						<Link className="text-brand underline" href={params.enrollmentUrl}>
							Set up authenticator app
						</Link>
						<Text className="mt-4 text-neutral-light text-sm">
							This link expires in 30 minutes. Sign in again to receive a new
							link.
						</Text>
					</Container>
				</Body>
			</Tailwind>
		</Html>
	);
}
