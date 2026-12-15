import type { PlaybackReport } from './api';
import { secondsToTicks } from './time';
import type { PlayMethod } from './types';

/** The calls the reporter needs from the API, so tests can pass a fake. */
export interface ReportingApi {
	reportPlaybackStart(report: PlaybackReport): Promise<void>;
	reportPlaybackProgress(report: PlaybackReport & { eventName?: string }): Promise<void>;
	reportPlaybackStopped(report: PlaybackReport): Promise<void>;
}

export interface ReporterSession {
	itemId: string;
	mediaSourceId: string;
	playSessionId: string;
	playMethod: PlayMethod;
	audioStreamIndex?: number;
}

/**
 * Keeps the server up to date with what's playing. This is what makes resume
 * and "watched" work: the server stores the last reported position, and marks
 * the item played when playback stops near the end.
 */
export class ProgressReporter {
	private started = false;
	private stopped = false;
	private lastProgressAt = -Infinity;
	private paused = false;

	constructor(
		private readonly api: ReportingApi,
		private session: ReporterSession,
		private readonly intervalMs = 10_000,
		private readonly onError: (error: unknown) => void = () => {},
	) {}

	/** Use when the stream changes (for example a transcode restarted at a new position). */
	updateSession(session: ReporterSession): void {
		this.session = session;
	}

	async start(positionSeconds: number, now: number): Promise<void> {
		if (this.started) {
			return;
		}
		this.started = true;
		this.lastProgressAt = now;
		await this.send(() => this.api.reportPlaybackStart(this.report(positionSeconds)));
	}

	/** Call often; only sends when the interval has passed. */
	async tick(positionSeconds: number, now: number): Promise<void> {
		if (!this.started || this.stopped || now - this.lastProgressAt < this.intervalMs) {
			return;
		}
		this.lastProgressAt = now;
		await this.send(() => this.api.reportPlaybackProgress({ ...this.report(positionSeconds), eventName: 'TimeUpdate' }));
	}

	async setPaused(paused: boolean, positionSeconds: number, now: number): Promise<void> {
		if (!this.started || this.stopped || paused === this.paused) {
			return;
		}
		this.paused = paused;
		this.lastProgressAt = now;
		await this.send(() =>
			this.api.reportPlaybackProgress({ ...this.report(positionSeconds), eventName: paused ? 'Pause' : 'Unpause' }),
		);
	}

	/** Reports a seek straight away so the saved position is right even if the app is closed next. */
	async seeked(positionSeconds: number, now: number): Promise<void> {
		if (!this.started || this.stopped) {
			return;
		}
		this.lastProgressAt = now;
		await this.send(() => this.api.reportPlaybackProgress({ ...this.report(positionSeconds), eventName: 'TimeUpdate' }));
	}

	async stop(positionSeconds: number): Promise<void> {
		if (!this.started || this.stopped) {
			return;
		}
		this.stopped = true;
		await this.send(() => this.api.reportPlaybackStopped(this.report(positionSeconds)));
	}

	private report(positionSeconds: number): PlaybackReport {
		return {
			itemId: this.session.itemId,
			mediaSourceId: this.session.mediaSourceId,
			playSessionId: this.session.playSessionId,
			playMethod: this.session.playMethod,
			audioStreamIndex: this.session.audioStreamIndex,
			positionTicks: secondsToTicks(positionSeconds),
			isPaused: this.paused,
		};
	}

	private async send(call: () => Promise<void>): Promise<void> {
		try {
			await call();
		} catch (error) {
			// Reporting must never interrupt playback.
			this.onError(error);
		}
	}
}
