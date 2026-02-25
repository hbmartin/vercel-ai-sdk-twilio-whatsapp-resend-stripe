import { useCallback, useEffect, useRef, useState } from "react";

interface UseExpiringMessageParams {
	durationMs: number;
}

interface UseExpiringMessageResult {
	message: string | null;
	clearMessage: () => void;
	showMessage: (nextMessage: string) => void;
}

export function useExpiringMessage({
	durationMs,
}: UseExpiringMessageParams): UseExpiringMessageResult {
	const [message, setMessage] = useState<string | null>(null);
	const timeoutRef = useRef<number | undefined>(undefined);

	const clearMessage = useCallback(() => {
		if (timeoutRef.current !== undefined) {
			clearTimeout(timeoutRef.current);
			timeoutRef.current = undefined;
		}
		setMessage(null);
	}, []);

	const showMessage = useCallback(
		(nextMessage: string) => {
			if (timeoutRef.current !== undefined) {
				clearTimeout(timeoutRef.current);
			}
			setMessage(nextMessage);
			timeoutRef.current = window.setTimeout(() => {
				setMessage(null);
				timeoutRef.current = undefined;
			}, durationMs);
		},
		[durationMs],
	);

	useEffect(() => clearMessage, [clearMessage]);

	return {
		message,
		clearMessage,
		showMessage,
	};
}
