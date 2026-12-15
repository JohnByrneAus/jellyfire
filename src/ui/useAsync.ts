import { useCallback, useEffect, useRef, useState } from 'react';

export interface AsyncState<T> {
	data: T | undefined;
	error: unknown;
	loading: boolean;
	reload: () => void;
}

/** Runs an async loader on mount (and when deps change), ignoring results that arrive after unmount. */
export function useAsync<T>(loader: () => Promise<T>, deps: unknown[]): AsyncState<T> {
	const [data, setData] = useState<T>();
	const [error, setError] = useState<unknown>(null);
	const [loading, setLoading] = useState(true);
	const [attempt, setAttempt] = useState(0);
	const loaderRef = useRef(loader);
	loaderRef.current = loader;

	useEffect(() => {
		let cancelled = false;
		setLoading(true);
		setError(null);
		loaderRef
			.current()
			.then((result) => {
				if (!cancelled) {
					setData(result);
				}
			})
			.catch((cause) => {
				if (!cancelled) {
					setError(cause);
				}
			})
			.finally(() => {
				if (!cancelled) {
					setLoading(false);
				}
			});
		return () => {
			cancelled = true;
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [...deps, attempt]);

	const reload = useCallback(() => setAttempt((n) => n + 1), []);
	return { data, error, loading, reload };
}
