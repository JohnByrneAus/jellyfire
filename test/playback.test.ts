import { describe, expect, it } from 'vitest';
import { JellyfinApi } from '../src/core/api';
import { buildDeviceProfile, directPlayProblem } from '../src/core/deviceProfile';
import { chooseStream, PlaybackError, resumePositionSeconds } from '../src/core/playback';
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
