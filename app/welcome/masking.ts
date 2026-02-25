export function maskEmail(email: string): string {
	const atIndex = email.indexOf("@");
	if (atIndex <= 0) {
		return "***";
	}
	const local = email.slice(0, atIndex);
	const domain = email.slice(atIndex);
	if (local.length <= 1) {
		return `${local}***${domain}`;
	}
	return `${local[0]}***${domain}`;
}

export function maskPhone(phone: string): string {
	if (phone.length <= 7) {
		return "***";
	}
	const visible = phone.startsWith("+") ? 2 : 1;
	return `${phone.slice(0, visible)}***${phone.slice(-4)}`;
}
