const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function formatRelativeTime(date: Date, now: Date): string {
	const diff = now.getTime() - date.getTime();

	if (diff < 0) {
		return "in the future";
	}
	if (diff < MINUTE) {
		return "just now";
	}
	if (diff < HOUR) {
		const mins = Math.floor(diff / MINUTE);
		return `${mins}m ago`;
	}
	if (diff < DAY) {
		const hours = Math.floor(diff / HOUR);
		return `${hours}h ago`;
	}
	const days = Math.floor(diff / DAY);
	return `${days}d ago`;
}
