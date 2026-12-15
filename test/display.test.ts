import { describe, expect, it } from 'vitest';
import { JellyfinApi } from '../src/core/api';
import { cardTitles, episodeCode, findNextEpisode, progressFraction } from '../src/core/display';
import { formatClock, formatRuntime } from '../src/core/time';
import { pickTrickplay, trickplayFrame } from '../src/core/trickplay';
import type { BaseItem } from '../src/core/types';

const episode: BaseItem = {
	Id: 'e3',
	Name: 'The Third',
	Type: 'Episode',
	SeriesId: 's',
	SeriesName: 'Show',
	ParentIndexNumber: 1,
	IndexNumber: 3,
};

describe('display helpers', () => {
	it('labels episodes', () => {
		expect(episodeCode(episode)).toBe('S1:E3');
		expect(cardTitles(episode)).toEqual({ title: 'Show', subtitle: 'S1:E3 · The Third' });
		expect(cardTitles({ Id: 'm', Name: 'Film', Type: 'Movie', ProductionYear: 1999 })).toEqual({
			title: 'Film',
			subtitle: '1999',
		});
	});

	it('computes progress', () => {
		expect(progressFraction({ ...episode, RunTimeTicks: 100, UserData: { PlaybackPositionTicks: 25 } })).toBe(0.25);
		expect(progressFraction(episode)).toBeNull();
	});

	it('formats times', () => {
		expect(formatClock(65)).toBe('1:05');
		expect(formatClock(3725)).toBe('1:02:05');
		expect(formatRuntime(102 * 60 * 1e7)).toBe('1h 42m');
		expect(formatRuntime(24 * 60 * 1e7)).toBe('24m');
		expect(formatRuntime(0)).toBe('');
	});

	it('finds the next episode', async () => {
		const fetchImpl = async () =>
			new Response(JSON.stringify({ Items: [episode, { ...episode, Id: 'e4', IndexNumber: 4 }], TotalRecordCount: 2 }));
		const api = new JellyfinApi('http://s', { clientName: 'c', clientVersion: '1', deviceName: 'd', deviceId: 'id' }, fetchImpl);
		api.setSession('u', 't');
		expect((await findNextEpisode(api, episode))?.Id).toBe('e4');

		const lastFetch = async () => new Response(JSON.stringify({ Items: [episode], TotalRecordCount: 1 }));
		const api2 = new JellyfinApi('http://s', { clientName: 'c', clientVersion: '1', deviceName: 'd', deviceId: 'id' }, lastFetch);
		api2.setSession('u', 't');
		expect(await findNextEpisode(api2, episode)).toBeNull();
	});
});

describe('trickplay', () => {
	const info = { Width: 320, Height: 180, TileWidth: 10, TileHeight: 10, ThumbnailCount: 250, Interval: 10_000 };

	it('picks the closest width', () => {
		const item: BaseItem = { Id: 'i', Name: 'n', Type: 'Movie', Trickplay: { m: { '320': info, '640': { ...info, Width: 640 } } } };
		expect(pickTrickplay(item, 'm', 600)?.width).toBe(640);
		expect(pickTrickplay(item, 'other', 300)?.width).toBe(320);
		expect(pickTrickplay({ Id: 'i', Name: 'n', Type: 'Movie' }, 'm')).toBeNull();
	});

	it('locates a frame inside the tile grid', () => {
		// 1234 s -> thumbnail 123 -> tile 1, cell 23 -> column 3, row 2
		expect(trickplayFrame(320, info, 1234)).toMatchObject({ tileIndex: 1, x: 960, y: 360, tileImageWidth: 3200 });
		// Past the end clamps to the last thumbnail (249 -> tile 2, cell 49)
		expect(trickplayFrame(320, info, 99_999)).toMatchObject({ tileIndex: 2, x: 2880, y: 720 });
	});
});
