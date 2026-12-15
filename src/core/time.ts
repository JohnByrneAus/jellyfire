/** Jellyfin measures time in "ticks": 10,000,000 ticks per second. */
export const TICKS_PER_SECOND = 10_000_000;

export function ticksToSeconds(ticks: number | null | undefined): number {
	return ticks ? ticks / TICKS_PER_SECOND : 0;
}

export function secondsToTicks(seconds: number): number {
	return Math.max(0, Math.round(seconds * TICKS_PER_SECOND));
}

/** Formats seconds as m:ss or h:mm:ss. */
export function formatClock(totalSeconds: number): string {
	const s = Math.max(0, Math.floor(totalSeconds));
	const hours = Math.floor(s / 3600);
	const minutes = Math.floor((s % 3600) / 60);
	const seconds = s % 60;
	const ss = String(seconds).padStart(2, '0');
	if (hours > 0) {
		return `${hours}:${String(minutes).padStart(2, '0')}:${ss}`;
	}
	return `${minutes}:${ss}`;
}

/** Formats a runtime for display, for example "1h 42m" or "24m". */
export function formatRuntime(ticks: number | null | undefined): string {
	const minutes = Math.round(ticksToSeconds(ticks) / 60);
	if (minutes <= 0) {
		return '';
	}
	const hours = Math.floor(minutes / 60);
	const rest = minutes % 60;
	if (hours === 0) {
		return `${rest}m`;
	}
	return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}
