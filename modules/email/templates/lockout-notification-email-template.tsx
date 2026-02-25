import {
	Body,
	Container,
	Head,
	Html,
	Tailwind,
	Text,
} from "@react-email/components";
import { emailTailwindConfig } from "./email-tailwind-config";

export interface LockoutNotificationEmailTemplateProps {
	scope: "password" | "totp";
	ipAddress?: string;
	retryAfterMinutes: number;
}

export function LockoutNotificationEmailTemplate(
	params: LockoutNotificationEmailTemplateProps,
) {
	const scopeLabel = params.scope === "password" ? "password" : "two-factor";

	return (
		<Html>
			<Tailwind config={emailTailwindConfig}>
				<Head />
				<Body className="bg-neutral-dark py-10 font-sans">
					<Container className="mx-auto max-w-[600px] bg-neutral-dark px-10 py-10">
						<Text className="font-bold text-lg text-neutral-light">
							Suspicious login activity detected
						</Text>
						<Text className="text-neutral-light">
							Your account has been temporarily locked after multiple failed{" "}
							{scopeLabel} attempts.
						</Text>
						{params.ipAddress && (
							<Text className="text-neutral-light">
								Origin IP address: {params.ipAddress}
							</Text>
						)}
						<Text className="text-neutral-light">
							You can try again in {params.retryAfterMinutes}{" "}
							{params.retryAfterMinutes === 1 ? "minute" : "minutes"}.
						</Text>
						<Text className="text-neutral-light">
							If this was not you, please secure your account immediately.
						</Text>
					</Container>
				</Body>
			</Tailwind>
		</Html>
	);
}
