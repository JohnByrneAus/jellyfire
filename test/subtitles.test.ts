import { describe, expect, it } from 'vitest';
import { audioTracks, cueTextAt, parseVtt, subtitleTracks } from '../src/core/subtitles';
import type { MediaSourceInfo } from '../src/core/types';

describe('parseVtt', () => {
	it('reads cues with and without hours, and skips the header and notes', () => {
		const cues = parseVtt(
			[
				'WEBVTT',
				'',
				'NOTE made by a test',
				'',
				'1',
				'00:00:01.000 --> 00:00:04.000',
				'First line',
				'',
				'02:05.500 --> 02:07.250 align:start position:10%',
				'Second',
				'two lines',
			].join('\n'),
		);
		expect(cues).toEqual([
			{ start: 1, end: 4, text: 'First line' },
			{ start: 125.5, end: 127.25, text: 'Second\ntwo lines' },
		]);
	});

	it('removes styling tags and ASS overrides, and decodes entities', () => {
		const [cue] = parseVtt('WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n{\\an8}<i>Hello</i> <v Bob>Tom &amp; Jerry</v>');
		expect(cue.text).toBe('Hello Tom & Jerry');
	});

	it('accepts Windows line endings and SRT-style commas, and drops broken cues', () => {
		const cues = parseVtt('WEBVTT\r\n\r\n00:00:01,000 --> 00:00:02,000\r\nOk\r\n\r\n00:00:05.000 --> 00:00:04.000\r\nBackwards');
		expect(cues).toEqual([{ start: 1, end: 2, text: 'Ok' }]);
	});
});

describe('cueTextAt', () => {
	const cues = parseVtt(
		'WEBVTT\n\n00:00:01.000 --> 00:00:04.000\nA\n\n00:00:03.000 --> 00:00:06.000\nB\n\n00:00:10.000 --> 00:00:11.000\nC',
	);

	it('shows the cue for the position, and nothing between cues', () => {
		expect(cueTextAt(cues, 0.5)).toBe('');
		expect(cueTextAt(cues, 1)).toBe('A');
		expect(cueTextAt(cues, 7)).toBe('');
		expect(cueTextAt(cues, 10.5)).toBe('C');
		expect(cueTextAt(cues, 11)).toBe('');
	});

	it('joins overlapping cues', () => {
		expect(cueTextAt(cues, 3.5)).toBe('A\nB');
	});
});

describe('track lists', () => {
	const source: MediaSourceInfo = {
		Id: 'm',
		MediaStreams: [
			{ Index: 0, Type: 'Video', Codec: 'h264' },
			{ Index: 1, Type: 'Audio', Codec: 'aac', DisplayTitle: 'English - AAC - Stereo - Default' },
			{ Index: 2, Type: 'Audio', Codec: 'aac', Language: 'fre' },
			{ Index: 3, Type: 'Subtitle', Codec: 'subrip', Language: 'eng', IsTextSubtitleStream: true },
			{ Index: 4, Type: 'Subtitle', Codec: 'ass', DisplayTitle: 'Styled', IsTextSubtitleStream: true },
			{ Index: 5, Type: 'Subtitle', Codec: 'PGSSUB', Language: 'eng', IsTextSubtitleStream: false, IsForced: true },
			{ Index: 6, Type: 'Subtitle', Codec: 'srt', Language: 'fr', IsExternal: true, IsTextSubtitleStream: true },
		],
	};

	it('lists audio tracks with readable names', () => {
		expect(audioTracks(source).map((t) => [t.index, t.label])).toEqual([
			[1, 'English - AAC - Stereo - Default'],
			[2, 'French - AAC'],
		]);
	});

	it('marks which subtitles the app draws and which the server burns in', () => {
		expect(subtitleTracks(source)).toEqual([
			{ index: 3, label: 'English - SUBRIP', drawnByApp: true },
			{ index: 4, label: 'Styled', drawnByApp: false },
			{ index: 5, label: 'English - PGSSUB - Forced', drawnByApp: false },
			{ index: 6, label: 'French - SRT - External', drawnByApp: true },
		]);
	});
});
