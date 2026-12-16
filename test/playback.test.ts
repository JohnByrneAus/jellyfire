import { describe, expect, it } from 'vitest';
import { JellyfinApi } from '../src/core/api';
import { buildDeviceProfile, directPlayProblem } from '../src/core/deviceProfile';
import { chooseStream, PlaybackError, resumePositionSeconds, startPlayback } from '../src/core/playback';
import type { BaseItem } from '../src/core/types';

const api = new JellyfinApi('http://s', { clientName: 'c', clientVersion: '1', deviceName: 'd', deviceId: 'id' });
api.setSession('u', 'tok');

describe('chooseStream', () => {
	it('direct plays when the server allows it, seeking in the file', () => {
		const session = chooseStream(
			api,
			'item',
			{ PlaySessionId: 'p', MediaSources: [{ Id: 'm', SupportsDirectPlay: true, RunTimeTicks: 600_000_000 }] },
			120,
		);
		expect(session.playMethod).toBe('DirectPlay');
		expect(session.url).toContain('/Videos/item/stream?static=true');
		expect(session.initialSeekSeconds).toBe(120);
		expect(session.streamOffsetSeconds).toBe(0);
		expect(session.durationSeconds).toBe(60);
		expect(session.seekRestartsStream).toBe(false);
	});

	it('uses the transcoding URL otherwise, with the start as an offset', () => {
		const session = chooseStream(
			api,
			'item',
			{
				PlaySessionId: 'p',
				MediaSources: [{ Id: 'm', SupportsDirectPlay: false, TranscodingUrl: '/videos/item/stream.ts?x=1' }],
			},
			120,
		);
		expect(session.playMethod).toBe('Transcode');
		expect(session.url).toBe('http://s/videos/item/stream.ts?x=1');
		expect(session.streamOffsetSeconds).toBe(120);
		expect(session.initialSeekSeconds).toBe(0);
		expect(session.seekRestartsStream).toBe(true);
	});

	it('reports direct stream (remux) separately from a full transcode', () => {
		const session = chooseStream(
			api,
			'item',
			{ PlaySessionId: 'p', MediaSources: [{ Id: 'm', SupportsDirectStream: true, TranscodingUrl: '/v' }] },
			0,
		);
		expect(session.playMethod).toBe('DirectStream');
	});

	it('explains failures', () => {
		expect(() => chooseStream(api, 'i', { PlaySessionId: 'p', MediaSources: [], ErrorCode: 'NotAllowed' }, 0)).toThrow(
			/NotAllowed/,
		);
		expect(() => chooseStream(api, 'i', { PlaySessionId: 'p', MediaSources: [] }, 0)).toThrow(PlaybackError);
		expect(() => chooseStream(api, 'i', { PlaySessionId: 'p', MediaSources: [{ Id: 'm' }] }, 0)).toThrow(
			PlaybackError,
		);
	});
});

describe('resumePositionSeconds', () => {
	const item = (position: number, runtime = 3600): BaseItem => ({
		Id: 'i',
		Name: 'n',
		Type: 'Movie',
		RunTimeTicks: runtime * 1e7,
		UserData: { PlaybackPositionTicks: position * 1e7 },
	});

	it('resumes from the saved position', () => {
		expect(resumePositionSeconds(item(754))).toBe(754);
	});
	it('starts at 0 when barely started, nearly finished, or starting over', () => {
		expect(resumePositionSeconds(item(3))).toBe(0);
		expect(resumePositionSeconds(item(3595))).toBe(0);
		expect(resumePositionSeconds(item(754), true)).toBe(0);
		expect(resumePositionSeconds({ Id: 'i', Name: 'n', Type: 'Movie' })).toBe(0);
	});
});

describe('directPlayProblem', () => {
	const profile = buildDeviceProfile();
	const source = (container: string, video: string, audio: string) => ({
		Container: container,
		MediaStreams: [
			{ Index: 0, Type: 'Video', Codec: video },
			{ Index: 1, Type: 'Audio', Codec: audio },
		],
	});

	it('accepts files the device plays', () => {
		expect(directPlayProblem(profile, source('mkv', 'h264', 'aac'))).toBeNull();
		expect(directPlayProblem(profile, source('mp4', 'hevc', 'flac'))).toBeNull();
	});

	it('names what the device cannot play', () => {
		expect(directPlayProblem(profile, source('mkv', 'h264', 'dts'))).toBe('audio codec dts');
		expect(directPlayProblem(profile, source('mkv', 'h264', 'ac3'))).toBe('audio codec ac3');
		expect(directPlayProblem(profile, source('mkv', 'h264', 'eac3'))).toBe('audio codec eac3');
		expect(directPlayProblem(profile, source('mkv', 'mpeg4', 'aac'))).toBe('video codec mpeg4');
		expect(directPlayProblem(profile, source('avi', 'h264', 'aac'))).toBe('container avi');
	});

	it('checks the chosen audio track, not just the first', () => {
		const multi = {
			Container: 'mkv',
			MediaStreams: [
				{ Index: 0, Type: 'Video', Codec: 'h264' },
				{ Index: 1, Type: 'Audio', Codec: 'truehd' },
				{ Index: 2, Type: 'Audio', Codec: 'aac' },
			],
		};
		expect(directPlayProblem(profile, multi, 2)).toBeNull();
		expect(directPlayProblem(profile, multi, 1)).toBe('audio codec truehd');
	});
});

describe('buildDeviceProfile', () => {
	it('asks for AAC audio in converted video streams', () => {
		// AC3 in a converted MPEG-TS stream fails to play on a Fire TV Stick 4K Select.
		const video = buildDeviceProfile().TranscodingProfiles.find((p) => p.Type === 'Video');
		expect(video?.AudioCodec).toBe('aac');
	});

	it('direct plays Dolby Digital only when asked to', () => {
		const dolby = buildDeviceProfile({ extraAudioCodecs: ['ac3', 'eac3'] });
		const mkv = { Container: 'mkv', MediaStreams: [{ Index: 0, Type: 'Video', Codec: 'h264' }, { Index: 1, Type: 'Audio', Codec: 'eac3' }] };
		expect(directPlayProblem(dolby, mkv)).toBeNull();
		expect(directPlayProblem(buildDeviceProfile(), mkv)).toBe('audio codec eac3');
	});
});

describe('startPlayback track choices', () => {
	const item: BaseItem = { Id: 'item', Name: 'n', Type: 'Episode', RunTimeTicks: 600_000_000 };
	const streams = [
		{ Index: 0, Type: 'Video', Codec: 'h264' },
		{ Index: 1, Type: 'Audio', Codec: 'aac', IsDefault: true },
		{ Index: 2, Type: 'Audio', Codec: 'aac' },
		{ Index: 3, Type: 'Subtitle', Codec: 'subrip', IsTextSubtitleStream: true },
		{ Index: 4, Type: 'Subtitle', Codec: 'ass', IsTextSubtitleStream: true },
	];

	/** A server that offers direct play unless asked not to, and records each PlaybackInfo request. */
	function fakeServer(defaults: { audio?: number; subtitle?: number } = {}) {
		const requests: Record<string, unknown>[] = [];
		const fetchImpl = async (_url: string, init?: RequestInit) => {
			const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
			requests.push(body);
			const direct = body.EnableDirectPlay !== false;
			const source = {
				Id: 'm',
				Container: 'mkv',
				RunTimeTicks: 600_000_000,
				MediaStreams: streams,
				SupportsDirectPlay: direct,
				SupportsDirectStream: true,
				TranscodingUrl: direct ? undefined : '/videos/item/stream.ts?x=1',
				DefaultAudioStreamIndex: defaults.audio ?? 1,
				DefaultSubtitleStreamIndex: defaults.subtitle ?? -1,
			};
			return new Response(JSON.stringify({ PlaySessionId: 'p', MediaSources: [source] }), { status: 200 });
		};
		const server = new JellyfinApi('http://s', { clientName: 'c', clientVersion: '1', deviceName: 'd', deviceId: 'id' }, fetchImpl);
		server.setSession('u', 'tok');
		return { server, requests };
	}
	const profile = buildDeviceProfile();

	it('plays the file directly with its default audio and no burned subtitles', async () => {
		const { server, requests } = fakeServer({ subtitle: 3 });
		const session = await startPlayback(server, item, profile);
		expect(session.playMethod).toBe('DirectPlay');
		expect(requests).toHaveLength(1);
		expect(requests[0].SubtitleStreamIndex).toBe(-1);
		expect(session.audioStreamIndex).toBe(1);
		expect(session.defaultSubtitleIndex).toBe(3);
	});

	it('asks the server to repackage when another audio track is chosen', async () => {
		const { server, requests } = fakeServer();
		const session = await startPlayback(server, item, profile, { audioStreamIndex: 2, startSeconds: 30 });
		expect(requests[1]).toMatchObject({ EnableDirectPlay: false, AudioStreamIndex: 2 });
		expect(session.playMethod).toBe('DirectStream');
		expect(session.streamOffsetSeconds).toBe(30);
		expect(session.audioStreamIndex).toBe(2);
		expect(requests[1].AllowAudioStreamCopy).toBe(true);
	});

	it("follows the person's audio language setting when it isn't the file's default", async () => {
		const { server, requests } = fakeServer({ audio: 2 });
		const session = await startPlayback(server, item, profile);
		expect(requests[1]).toMatchObject({ EnableDirectPlay: false, AudioStreamIndex: 2 });
		expect(session.audioStreamIndex).toBe(2);
	});

	it('can ask for the video to be re-encoded so a stream starts exactly in step', async () => {
		const { server, requests } = fakeServer();
		const session = await startPlayback(server, item, profile, { reencodeVideo: true, startSeconds: 90 });
		expect(requests[1]).toMatchObject({ EnableDirectPlay: false, AllowVideoStreamCopy: false, AllowAudioStreamCopy: false });
		expect(session.keepsVideoTimestamps).toBe(true);
		expect(session.videoReencoded).toBe(true);
	});

	it('asks the server to burn in a subtitle track', async () => {
		const { server, requests } = fakeServer();
		const session = await startPlayback(server, item, profile, { burnSubtitleIndex: 4 });
		expect(requests[0].SubtitleStreamIndex).toBe(4);
		expect(requests[1]).toMatchObject({ EnableDirectPlay: false, SubtitleStreamIndex: 4, AllowAudioStreamCopy: false });
		const video = (requests[1].DeviceProfile as { TranscodingProfiles: { Type: string; CopyTimestamps?: boolean }[] })
			.TranscodingProfiles.find((p) => p.Type === 'Video');
		expect(video?.CopyTimestamps).toBe(true);
		expect(session.burnedSubtitleIndex).toBe(4);
		expect(session.seekRestartsStream).toBe(true);
		expect(session.keepsVideoTimestamps).toBe(true);
		// The shared profile isn't changed.
		expect(profile.TranscodingProfiles.find((p) => p.Type === 'Video')?.CopyTimestamps).toBeUndefined();
	});
});
