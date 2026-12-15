import { describe, expect, it } from 'vitest';
import type { PlaybackReport } from '../src/core/api';
import { ProgressReporter, type ReportingApi } from '../src/core/progressReporter';

function fakeApi() {
	const calls: { kind: string; report: PlaybackReport & { eventName?: string } }[] = [];
	const api: ReportingApi = {
		reportPlaybackStart: async (report) => void calls.push({ kind: 'start', report }),
		reportPlaybackProgress: async (report) => void calls.push({ kind: 'progress', report }),
		reportPlaybackStopped: async (report) => void calls.push({ kind: 'stop', report }),
	};
	return { api, calls };
}

const session = { itemId: 'i', mediaSourceId: 'm', playSessionId: 'p', playMethod: 'DirectPlay' as const };

describe('ProgressReporter', () => {
	it('reports start, periodic progress and stop with positions in ticks', async () => {
		const { api, calls } = fakeApi();
		const reporter = new ProgressReporter(api, session, 10_000);
		await reporter.start(12, 0);
		await reporter.tick(15, 5_000); // too soon
		await reporter.tick(22, 10_000);
		await reporter.stop(30);
		expect(calls.map((c) => c.kind)).toEqual(['start', 'progress', 'stop']);
		expect(calls[0].report.positionTicks).toBe(120_000_000);
		expect(calls[1].report.positionTicks).toBe(220_000_000);
		expect(calls[2].report.positionTicks).toBe(300_000_000);
		expect(calls[2].report.playSessionId).toBe('p');
	});

	it('reports pause and unpause straight away, once each', async () => {
		const { api, calls } = fakeApi();
		const reporter = new ProgressReporter(api, session);
		await reporter.start(0, 0);
		await reporter.setPaused(true, 5, 1000);
		await reporter.setPaused(true, 5, 1100);
		await reporter.setPaused(false, 5, 2000);
		expect(calls.slice(1).map((c) => [c.report.eventName, c.report.isPaused])).toEqual([
			['Pause', true],
			['Unpause', false],
		]);
	});

	it('sends nothing before start or after stop', async () => {
		const { api, calls } = fakeApi();
		const reporter = new ProgressReporter(api, session);
		await reporter.tick(10, 100_000);
		await reporter.stop(10);
		expect(calls).toHaveLength(0);
		await reporter.start(0, 0);
		await reporter.stop(1);
		await reporter.stop(2);
		await reporter.tick(3, 100_000);
		expect(calls.map((c) => c.kind)).toEqual(['start', 'stop']);
	});

	it('swallows network errors', async () => {
		const errors: unknown[] = [];
		const api: ReportingApi = {
			reportPlaybackStart: async () => {
				throw new Error('offline');
			},
			reportPlaybackProgress: async () => {},
			reportPlaybackStopped: async () => {},
		};
		const reporter = new ProgressReporter(api, session, 10_000, (e) => errors.push(e));
		await expect(reporter.start(0, 0)).resolves.toBeUndefined();
		expect(errors).toHaveLength(1);
	});

	it('uses the updated session after a stream restart', async () => {
		const { api, calls } = fakeApi();
		const reporter = new ProgressReporter(api, session);
		await reporter.start(0, 0);
		reporter.updateSession({ ...session, playSessionId: 'p2', playMethod: 'Transcode' });
		await reporter.stop(50);
		expect(calls[1].report.playSessionId).toBe('p2');
		expect(calls[1].report.playMethod).toBe('Transcode');
	});
});
