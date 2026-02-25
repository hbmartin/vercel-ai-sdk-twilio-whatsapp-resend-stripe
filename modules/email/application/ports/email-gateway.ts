import type { ReactElement } from "react";
import type { EmailId } from "@/modules/email/domain";
import type { NormalizedEmail } from "@/modules/kernel";

export interface SendEmailParams {
	to: NormalizedEmail | readonly NormalizedEmail[];
	from?: NormalizedEmail | undefined;
	replyTo?: NormalizedEmail | NormalizedEmail[] | undefined;
	subject: string;
	react: ReactElement;
}

export interface SendEmailResult {
	id: EmailId;
}

export interface EmailGateway {
	sendEmail(params: SendEmailParams): Promise<SendEmailResult>;
}
