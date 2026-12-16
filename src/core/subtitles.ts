import type { MediaSourceInfo, MediaStream } from './types';

/** One subtitle line (or block of lines) and when to show it, in seconds of the video. */
export interface Cue {
	start: number;
	end: number;
	text: string;
}

/** A subtitle or audio track, as offered in the player's track menu. */
export interface Track {
	index: number;
	label: string;
	/**
	 * For subtitles: true when the app can draw it itself from WebVTT. False for
	 * picture-based formats (PGS, DVD) and styled ASS/SSA, which the server burns
	 * into the picture instead.
	 */
	drawnByApp: boolean;
}

/** Subtitle formats that keep their styling only when the server burns them in. */
const BURN_IN_CODECS = new Set(['ass', 'ssa']);

const LANGUAGE_NAMES: Record<string, string> = {
	eng: 'English',
	en: 'English',
	fre: 'French',
	fra: 'French',
	fr: 'French',
	ger: 'German',
	deu: 'German',
	de: 'German',
	spa: 'Spanish',
	es: 'Spanish',
	ita: 'Italian',
	it: 'Italian',
	jpn: 'Japanese',
	ja: 'Japanese',
	dut: 'Dutch',
	nld: 'Dutch',
	nl: 'Dutch',
	por: 'Portuguese',
	pt: 'Portuguese',
	chi: 'Chinese',
	zho: 'Chinese',
	zh: 'Chinese',
	kor: 'Korean',
	ko: 'Korean',
};

/**
 * Parses WebVTT into cues sorted by start time. Styling tags (<i>, <b>, <c.x>,
 * <v Name>) and ASS override blocks ({\an8}) are removed: the app draws plain text.
 */
export function parseVtt(vtt: string): Cue[] {
	const cues: Cue[] = [];
	const blocks = vtt.replace(/\r\n?/g, '\n').split(/\n{2,}/);
	for (const block of blocks) {
		const lines = block.split('\n');
		const timingAt = lines.findIndex((line) => line.includes('-->'));
		if (timingAt === -1) {
			continue; // The WEBVTT header, NOTE, STYLE or REGION blocks.
		}
		const [from, rest] = lines[timingAt].split('-->');
		const start = parseTimestamp(from);
		const end = parseTimestamp(rest.trim().split(/\s+/)[0]);
		if (start === null || end === null || end <= start) {
			continue;
		}
		const text = lines
			.slice(timingAt + 1)
			.map(cleanCueText)
			.filter((line) => line.length > 0)
			.join('\n');
		if (text) {
			cues.push({ start, end, text });
		}
	}
	return cues.sort((a, b) => a.start - b.start);
}

/** "01:02:03.456", "02:03.456" or "01:02:03,456" to seconds. */
function parseTimestamp(value: string): number | null {
	const match = value.trim().match(/^(?:(\d+):)?(\d{1,2}):(\d{1,2})[.,](\d{1,3})$/);
	if (!match) {
		return null;
	}
	const [, hours, minutes, seconds, fraction] = match;
	return Number(hours ?? 0) * 3600 + Number(minutes) * 60 + Number(seconds) + Number(fraction.padEnd(3, '0')) / 1000;
}

function cleanCueText(line: string): string {
	return line
		.replace(/<[^>]*>/g, '')
		.replace(/\{\\[^}]*\}/g, '')
		.replace(/&amp;/g, '&')
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&nbsp;/g, ' ')
		.trim();
}

/**
 * The text to show at a position, or '' for none. Overlapping cues are joined,
 * newest last. Cues are sorted by start, so this stops at the first cue that
 * starts after the position.
 */
export function cueTextAt(cues: Cue[], seconds: number): string {
	const showing: string[] = [];
	for (const cue of cues) {
		if (cue.start > seconds) {
			break;
		}
		if (seconds < cue.end) {
			showing.push(cue.text);
		}
	}
	return showing.join('\n');
}

function languageName(code?: string): string | undefined {
	return code ? (LANGUAGE_NAMES[code.toLowerCase()] ?? code) : undefined;
}

/** A short, readable name for a track: Jellyfin's DisplayTitle, or one built from its details. */
function trackLabel(stream: MediaStream): string {
	if (stream.DisplayTitle) {
		return stream.DisplayTitle;
	}
	const parts = [stream.Title ?? languageName(stream.Language) ?? `Track ${stream.Index}`];
	if (stream.Codec) {
		parts.push(stream.Codec.toUpperCase());
	}
	if (stream.IsForced) {
		parts.push('Forced');
	}
	if (stream.IsExternal) {
		parts.push('External');
	}
	return parts.join(' - ');
}

export function subtitleTracks(source: MediaSourceInfo | undefined): Track[] {
	return (source?.MediaStreams ?? [])
		.filter((stream) => stream.Type === 'Subtitle')
		.map((stream) => ({
			index: stream.Index,
			label: trackLabel(stream),
			drawnByApp:
				stream.IsTextSubtitleStream !== false && !BURN_IN_CODECS.has((stream.Codec ?? '').toLowerCase()),
		}));
}

export function audioTracks(source: MediaSourceInfo | undefined): Track[] {
	return (source?.MediaStreams ?? [])
		.filter((stream) => stream.Type === 'Audio')
		.map((stream) => ({ index: stream.Index, label: trackLabel(stream), drawnByApp: false }));
}
