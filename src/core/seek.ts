/**
 * Seek controller for a TV remote. It holds no timers of its own: the player
 * calls tick() regularly (for example every 100 ms) and passes the time in, so
 * the logic can be tested without a device.
 *
 * - Tap left or right: jump back 10 s or forward 30 s. Taps add up, so three
 *   quick taps forward move 90 s, with one seek at the end.
 * - Hold left or right: scrub, getting faster the longer the button is held.
 * - Release: the new position is shown and committed shortly afterwards, or
 *   at once with select. Back cancels and returns to where playback was.
 */

export type SeekDirection = -1 | 1;

export interface SpeedStep {
	/** How long the button has been held past the hold threshold, in ms. */
	afterMs: number;
	/** Seconds of video moved per second of holding. */
	rate: number;
}

export interface SeekConfig {
	tapBackSeconds: number;
	tapForwardSeconds: number;
	holdThresholdMs: number;
	commitDelayMs: number;
	speedSteps: SpeedStep[];
}

export const DEFAULT_SEEK_CONFIG: SeekConfig = {
	tapBackSeconds: 10,
	tapForwardSeconds: 30,
	holdThresholdMs: 400,
	commitDelayMs: 900,
	speedSteps: [
		{ afterMs: 0, rate: 20 },
		{ afterMs: 2000, rate: 60 },
		{ afterMs: 4000, rate: 180 },
		{ afterMs: 7000, rate: 400 },
	],
};

export interface SeekSnapshot {
	/** True while a seek is being chosen and hasn't been applied yet. */
	active: boolean;
	/** The position the seek would go to, in seconds. */
	target: number;
	/** True while a button is held down and scrubbing. */
	scrubbing: boolean;
	/** Current scrub speed in seconds per second, 0 when not scrubbing. */
	rate: number;
	direction: SeekDirection | 0;
}

export class SeekController {
	private active = false;
	private target = 0;
	private held: SeekDirection | null = null;
	private holdStart = 0;
	private lastAdvance = 0;
	private scrubbing = false;
	private commitAt: number | null = null;

	constructor(
		private readonly getPosition: () => number,
		private readonly getDuration: () => number,
		private readonly config: SeekConfig = DEFAULT_SEEK_CONFIG,
	) {}

	snapshot(now?: number): SeekSnapshot {
		return {
			active: this.active,
			target: this.target,
			scrubbing: this.scrubbing,
			rate: this.scrubbing && now !== undefined ? this.rateAt(now) : 0,
			direction: this.held ?? 0,
		};
	}

	keyDown(direction: SeekDirection, now: number): void {
		if (this.held === direction) {
			return; // Key repeat while held.
		}
		if (this.held !== null) {
			this.keyUp(this.held, now);
		}
		if (!this.active) {
			this.active = true;
			this.target = this.clamp(this.getPosition());
		}
		this.held = direction;
		this.holdStart = now;
		this.lastAdvance = now;
		this.scrubbing = false;
		this.commitAt = null;
	}

	keyUp(direction: SeekDirection, now: number): void {
		if (this.held !== direction) {
			return;
		}
		if (now - this.holdStart < this.config.holdThresholdMs && !this.scrubbing) {
			const step = direction < 0 ? this.config.tapBackSeconds : this.config.tapForwardSeconds;
			this.target = this.clamp(this.target + direction * step);
		} else {
			this.advance(now);
		}
		this.held = null;
		this.scrubbing = false;
		this.commitAt = now + this.config.commitDelayMs;
	}

	/** Advances scrubbing. Returns the position to seek to when a seek is due, otherwise null. */
	tick(now: number): number | null {
		if (this.held !== null) {
			this.advance(now);
			return null;
		}
		if (this.active && this.commitAt !== null && now >= this.commitAt) {
			return this.commit();
		}
		return null;
	}

	/** Applies the chosen position now (for example on select). Returns null if no seek is pending. */
	commit(): number | null {
		if (!this.active) {
			return null;
		}
		const target = this.target;
		this.reset();
		return target;
	}

	/** Abandons the pending seek. Returns true if there was one. */
	cancel(): boolean {
		const wasActive = this.active;
		this.reset();
		return wasActive;
	}

	private reset(): void {
		this.active = false;
		this.held = null;
		this.scrubbing = false;
		this.commitAt = null;
	}

	private advance(now: number): void {
		if (this.held === null) {
			return;
		}
		const scrubStart = this.holdStart + this.config.holdThresholdMs;
		if (now < scrubStart) {
			return;
		}
		if (!this.scrubbing) {
			this.scrubbing = true;
			this.lastAdvance = scrubStart;
		}
		// Integrate across speed steps so a long gap between ticks still moves the right distance.
		let from = this.lastAdvance;
		let moved = 0;
		while (from < now) {
			const heldFor = from - scrubStart;
			const step = this.stepIndex(heldFor);
			const next = this.config.speedSteps[step + 1];
			const until = next ? Math.min(now, scrubStart + next.afterMs) : now;
			moved += (this.config.speedSteps[step].rate * (until - from)) / 1000;
			from = until;
		}
		this.lastAdvance = now;
		this.target = this.clamp(this.target + this.held * moved);
	}

	private rateAt(now: number): number {
		const heldFor = now - this.holdStart - this.config.holdThresholdMs;
		return this.config.speedSteps[this.stepIndex(Math.max(0, heldFor))].rate;
	}

	private stepIndex(heldForMs: number): number {
		let index = 0;
		this.config.speedSteps.forEach((step, i) => {
			if (heldForMs >= step.afterMs) {
				index = i;
			}
		});
		return index;
	}

	private clamp(seconds: number): number {
		const duration = this.getDuration();
		const max = duration > 0 ? Math.max(0, duration - 1) : Number.MAX_SAFE_INTEGER;
		return Math.min(max, Math.max(0, seconds));
	}
}
