import { describe, expect, it } from 'vitest';
import { SeekController } from '../src/core/seek';

function make(position = 600, duration = 3600) {
	const state = { position, duration };
	const seek = new SeekController(
		() => state.position,
		() => state.duration,
	);
	return { seek, state };
}

describe('SeekController', () => {
	it('taps forward 30 s and commits after the delay', () => {
		const { seek } = make();
		seek.keyDown(1, 0);
		seek.keyUp(1, 100);
		expect(seek.snapshot().target).toBe(630);
		expect(seek.tick(500)).toBeNull();
		expect(seek.tick(1000)).toBe(630);
		expect(seek.snapshot().active).toBe(false);
	});

	it('taps back 10 s', () => {
		const { seek } = make();
		seek.keyDown(-1, 0);
		seek.keyUp(-1, 100);
		expect(seek.commit()).toBe(590);
	});

	it('adds up repeated taps into one seek', () => {
		const { seek } = make();
		for (let i = 0; i < 3; i++) {
			seek.keyDown(1, i * 200);
			seek.keyUp(1, i * 200 + 80);
			expect(seek.tick(i * 200 + 150)).toBeNull();
		}
		expect(seek.snapshot().target).toBe(690);
		expect(seek.tick(2000)).toBe(690);
	});

	it('ignores key repeats while a button is held', () => {
		const { seek } = make();
		seek.keyDown(1, 0);
		seek.keyDown(1, 50);
		seek.keyDown(1, 100);
		seek.keyUp(1, 150);
		expect(seek.commit()).toBe(630);
	});

	it('scrubs while held and speeds up over time', () => {
		const { seek } = make(0, 100_000);
		seek.keyDown(1, 0);
		seek.tick(400); // threshold reached, nothing moved yet
		expect(seek.snapshot().target).toBe(0);
		seek.tick(1400); // 1 s at 20 s/s
		expect(seek.snapshot().target).toBeCloseTo(20);
		seek.tick(2400); // 1 more s at 20 s/s
		expect(seek.snapshot().target).toBeCloseTo(40);
		seek.tick(3400); // 1 s at 60 s/s
		expect(seek.snapshot().target).toBeCloseTo(100);
		expect(seek.snapshot(3400).rate).toBe(60);
		seek.keyUp(1, 3400);
		expect(seek.snapshot().target).toBeCloseTo(100);
		expect(seek.tick(4300)).toBeCloseTo(100);
	});

	it('integrates correctly across speed steps when ticks are sparse', () => {
		const { seek } = make(0, 100_000);
		seek.keyDown(1, 0);
		seek.tick(400 + 5000); // 2 s @20 + 2 s @60 + 1 s @180
		expect(seek.snapshot().target).toBeCloseTo(40 + 120 + 180);
	});

	it('clamps to the start and end of the video', () => {
		const { seek } = make(5, 100);
		seek.keyDown(-1, 0);
		seek.keyUp(-1, 50);
		expect(seek.snapshot().target).toBe(0);
		seek.cancel();
		const end = make(95, 100).seek;
		end.keyDown(1, 0);
		end.keyUp(1, 50);
		expect(end.snapshot().target).toBe(99);
	});

	it('cancel abandons the pending seek', () => {
		const { seek } = make();
		seek.keyDown(1, 0);
		seek.keyUp(1, 50);
		expect(seek.cancel()).toBe(true);
		expect(seek.tick(5000)).toBeNull();
		expect(seek.cancel()).toBe(false);
	});

	it('switching direction mid-hold releases the first button', () => {
		const { seek } = make();
		seek.keyDown(1, 0);
		seek.keyDown(-1, 100); // forward counted as a tap (+30)
		seek.keyUp(-1, 150); // back tap (-10)
		expect(seek.commit()).toBe(620);
	});

	it('does not commit while a button is still held', () => {
		const { seek } = make();
		seek.keyDown(1, 0);
		expect(seek.tick(10_000)).toBeNull();
		expect(seek.snapshot().scrubbing).toBe(true);
	});
});
