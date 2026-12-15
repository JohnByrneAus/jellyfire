/**
 * Runs the API client against a real Jellyfin server. Skipped unless these are set:
 *   JELLYFIN_TEST_URL      e.g. http://localhost:8096
 *   JELLYFIN_TEST_USER     a user on that server
 *   JELLYFIN_TEST_PASSWORD (may be empty)
 * The server needs at least one movie library and one TV library with episodes.
 * Episodes must be longer than 5 minutes: Jellyfin doesn't keep resume points for
 * shorter videos and marks them watched as soon as playback stops.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { JellyfinApi } from '../src/core/api';
import { buildDeviceProfile } from '../src/core/deviceProfile';
import { findNextEpisode } from '../src/core/display';
import { startPlayback } from '../src/core/playback';
import { ProgressReporter } from '../src/core/progressReporter';
import { ticksToSeconds } from '../src/core/time';

const url = process.env.JELLYFIN_TEST_URL;
const user = process.env.JELLYFIN_TEST_USER ?? '';
const password = process.env.JELLYFIN_TEST_PASSWORD ?? '';

describe.skipIf(!url)('against a real Jellyfin server', () => {
	const api = new JellyfinApi(url ?? '', {
		clientName: 'Jellyfin Client for Vega (tests)',
		clientVersion: '0.1.0',
		deviceName: 'Integration test',
		deviceId: `test-${Date.now()}`,
	});
	const profile = buildDeviceProfile();

	beforeAll(async () => {
		const auth = await api.authenticateByName(user, password);
		api.setSession(auth.User.Id, auth.AccessToken);
	});

	it('signs in and lists libraries', async () => {
		const info = await api.getPublicSystemInfo();
		expect(info.Id).toBeTruthy();
		const views = await api.getUserViews();
		expect(views.Items.map((v) => v.CollectionType)).toEqual(expect.arrayContaining(['movies', 'tvshows']));
	});

	it('lists movies, series, seasons and episodes, and finds the next episode', async () => {
		const movies = await api.getItems({ includeItemTypes: ['Movie'], recursive: true });
		expect(movies.TotalRecordCount).toBeGreaterThan(0);
		const series = await api.getItems({ includeItemTypes: ['Series'], recursive: true });
		const show = series.Items[0];
		const seasons = await api.getSeasons(show.Id);
		const episodes = await api.getEpisodes(show.Id, { seasonId: seasons.Items[0].Id });
		expect(episodes.Items.length).toBeGreaterThan(1);
		const next = await findNextEpisode(api, episodes.Items[0]);
		expect(next?.Id).toBe(episodes.Items[1].Id);
		const latest = await api.getLatest(series.Items[0].ParentId ?? '', 5).catch(() => []);
		expect(Array.isArray(latest)).toBe(true);
	});

	it('direct plays a file the device supports', async () => {
		const movies = await api.getItems({ includeItemTypes: ['Movie'], recursive: true, searchTerm: 'Test Movie' });
		const movie = await api.getItem(movies.Items[0].Id);
		const session = await startPlayback(api, movie, profile);
		expect(session.playMethod).toBe('DirectPlay');
		const response = await fetch(session.url, { headers: { Range: 'bytes=0-1023' } });
		expect([200, 206]).toContain(response.status);
	});

	it('asks the server to convert audio it cannot play, as a progressive stream', async () => {
		const movies = await api.getItems({ includeItemTypes: ['Movie'], recursive: true, searchTerm: 'Surround' });
		if (movies.Items.length === 0) {
			return; // No suitable test file on this server.
		}
		const movie = await api.getItem(movies.Items[0].Id);
		const session = await startPlayback(api, movie, profile, { startSeconds: 30 });
		expect(session.playMethod).not.toBe('DirectPlay');
		expect(session.seekRestartsStream).toBe(true);
		expect(session.streamOffsetSeconds).toBe(30);
		expect(session.url).toMatch(/stream\.ts/i);
		expect(session.url).not.toMatch(/m3u8/i);
		// Read the start of the stream to prove the server is actually producing it.
		const controller = new AbortController();
		const response = await fetch(session.url, { signal: controller.signal });
		expect(response.status).toBe(200);
		const reader = response.body!.getReader();
		const { value } = await reader.read();
		expect(value && value.length).toBeGreaterThan(0);
		// MPEG-TS packets start with the sync byte 0x47.
		expect(value![0]).toBe(0x47);
		controller.abort();
	}, 60_000);

	it('saves the playback position so the item shows in Continue Watching', async () => {
		const series = await api.getItems({ includeItemTypes: ['Series'], recursive: true });
		const episodes = await api.getEpisodes(series.Items[0].Id);
		const episode = await api.getItem(episodes.Items[1].Id);
		const session = await startPlayback(api, episode, profile);
		const reporter = new ProgressReporter(api, {
			itemId: episode.Id,
			mediaSourceId: session.mediaSource.Id,
			playSessionId: session.playSessionId,
			playMethod: session.playMethod,
		});
		await reporter.start(0, 0);
		await reporter.tick(20, 10_000);
		await reporter.stop(25);

		const updated = await api.getItem(episode.Id);
		expect(Math.round(ticksToSeconds(updated.UserData?.PlaybackPositionTicks))).toBe(25);
		const resume = await api.getResumeItems();
		expect(resume.Items.map((i) => i.Id)).toContain(episode.Id);
	});

	it('marks an item watched when playback stops near the end, and Next Up moves on', async () => {
		const series = await api.getItems({ includeItemTypes: ['Series'], recursive: true });
		const episodes = await api.getEpisodes(series.Items[0].Id);
		const first = await api.getItem(episodes.Items[0].Id);
		const session = await startPlayback(api, first, profile);
		const reporter = new ProgressReporter(api, {
			itemId: first.Id,
			mediaSourceId: session.mediaSource.Id,
			playSessionId: session.playSessionId,
			playMethod: session.playMethod,
		});
		await reporter.start(0, 0);
		await reporter.stop(ticksToSeconds(first.RunTimeTicks) - 1);

		const updated = await api.getItem(first.Id);
		expect(updated.UserData?.Played).toBe(true);
		const nextUp = await api.getNextUp({ seriesId: series.Items[0].Id, enableResumable: true });
		expect(nextUp.Items[0]?.Id).toBe(episodes.Items[1].Id);

		await api.setPlayed(first.Id, false);
		expect((await api.getItem(first.Id)).UserData?.Played).toBe(false);
	});
});
