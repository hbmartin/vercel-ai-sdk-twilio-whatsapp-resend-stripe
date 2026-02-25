const MINUTE = 60;
const HOUR = MINUTE * 60;
const DAY = HOUR * 24;
const WEEK = DAY * 7;
const MONTH = DAY * 30;
const YEAR = DAY * 365;

interface TimeUnit {
	threshold: number;
	divisor: number;
	singular: string;
	plural: string;
}

const TIME_UNITS: TimeUnit[] = [
	{ threshold: YEAR, divisor: YEAR, singular: "year", plural: "years" },
	{ threshold: MONTH, divisor: MONTH, singular: "month", plural: "months" },
	{ threshold: WEEK, divisor: WEEK, singular: "week", plural: "weeks" },
	{ threshold: DAY * 2, divisor: DAY, singular: "day", plural: "days" },
	{ threshold: HOUR, divisor: HOUR, singular: "hour", plural: "hours" },
	{ threshold: MINUTE, divisor: MINUTE, singular: "minute", plural: "minutes" },
];

function formatUnit(value: number, singular: string, plural: string): string {
	return `${value} ${value === 1 ? singular : plural} ago`;
}

export function formatRelativeTime(date: Date | null): string {
	if (!date) {
		return "Never";
	}

	const now = new Date();
	const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);

	if (diffInSeconds < MINUTE) {
		return "Just now";
	}

	if (diffInSeconds >= DAY && diffInSeconds < DAY * 2) {
		return "Yesterday";
	}

	for (const unit of TIME_UNITS) {
		if (diffInSeconds >= unit.threshold) {
			const value = Math.floor(diffInSeconds / unit.divisor);
			return formatUnit(value, unit.singular, unit.plural);
		}
	}

	return "Just now";
}
