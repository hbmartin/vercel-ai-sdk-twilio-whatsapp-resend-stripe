import { useCallback, useState } from "react";

export type AsyncStatus = "loading" | "success" | "error";

export interface AsyncState<T> {
	status: AsyncStatus;
	data: T | null;
	error: Error | null;
}

interface UseAsyncStateParams<T> {
	initialData?: T | null;
}

interface UseAsyncStateResult<T> {
	state: AsyncState<T>;
	resetLoading: () => void;
	setLoading: () => void;
	setSuccess: (data: T) => void;
	setError: (error: Error) => void;
}

function buildInitialState<T>(initialData: T | null): AsyncState<T> {
	if (initialData === null) {
		return {
			status: "loading",
			data: null,
			error: null,
		};
	}

	return {
		status: "success",
		data: initialData,
		error: null,
	};
}

export function useAsyncState<T>({
	initialData = null,
}: UseAsyncStateParams<T> = {}): UseAsyncStateResult<T> {
	const [state, setState] = useState<AsyncState<T>>(() =>
		buildInitialState(initialData),
	);

	const setLoading = useCallback(() => {
		setState((currentState) => ({
			status: "loading",
			data: currentState.data,
			error: null,
		}));
	}, []);

	const resetLoading = useCallback(() => {
		setState({
			status: "loading",
			data: null,
			error: null,
		});
	}, []);

	const setSuccess = useCallback((data: T) => {
		setState({
			status: "success",
			data,
			error: null,
		});
	}, []);

	const setError = useCallback((error: Error) => {
		setState((currentState) => ({
			status: "error",
			data: currentState.data,
			error,
		}));
	}, []);

	return {
		state,
		resetLoading,
		setLoading,
		setSuccess,
		setError,
	};
}
