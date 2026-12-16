import type { JellyfinApi } from './api';
import { directPlayProblem, type DeviceProfile } from './deviceProfile';
import { secondsToTicks, ticksToSeconds } from './time';
import type { BaseItem, MediaSourceInfo, PlaybackInfoResponse, PlayMethod } from './types';

export interface PlaybackSession {
	itemId: string;
	url: string;
	playMethod: PlayMethod;
	mediaSource: MediaSourceInfo;
	playSessionId: string;
	/**
	 * Where the stream starts within the video, in seconds. A transcode that starts
	 * part-way through begins at time 0 in the player, so the real position is
	 * offset + player time. Direct play always has offset 0 and seeks in the file.
	 */
	streamOffsetSeconds: number;
	/** Where to seek once the file is loaded (direct play only). */
	initialSeekSeconds: number;
	durationSeconds: number;
	/** True when seeking means asking the server for a new stream. */
	seekRestartsStream: boolean;
	/** The audio track playing, as a MediaStream index. */
	audioStreamIndex?: number;
	/** The subtitle track the server is burning into the picture, if any. */
	burnedSubtitleIndex?: number;
	/**
	 * True when the stream keeps the video's own timestamps (CopyTimestamps), so
	 * it starts at the requested position rather than at 0.
	 */
	keepsVideoTimestamps?: boolean;
	/** True when the video was re-encoded only to start exactly in step (see reencodeVideo). */
	videoReencoded?: boolean;
	/** The subtitle track the person's Jellyfin settings choose for this item, if any. */
	defaultSubtitleIndex?: number;
}

export class PlaybackError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'PlaybackError';
	}
}

/** Picks how to play a media source from the server's PlaybackInfo answer. */
export function chooseStream(
	api: JellyfinApi,
	itemId: string,
	info: PlaybackInfoResponse,
	startSeconds: number,
): PlaybackSession {
	if (info.ErrorCode) {
		throw new PlaybackError(`The server can't play this item (${info.ErrorCode}).`);
	}
	const source = info.MediaSources?.[0];
	if (!source) {
		throw new PlaybackError('The server returned no playable version of this item.');
	}
	const durationSeconds = ticksToSeconds(source.RunTimeTicks);

	if (source.SupportsDirectPlay) {
		return {
			itemId,
			url: api.directPlayUrl(itemId, source.Id, info.PlaySessionId, source.ETag),
			playMethod: 'DirectPlay',
			mediaSource: source,
			playSessionId: info.PlaySessionId,
			streamOffsetSeconds: 0,
			initialSeekSeconds: startSeconds,
			durationSeconds,
			seekRestartsStream: false,
		};
	}

	if (source.TranscodingUrl) {
		return {
			itemId,
			url: api.absoluteUrl(source.TranscodingUrl),
			playMethod: source.SupportsDirectStream ? 'DirectStream' : 'Transcode',
			mediaSource: source,
			playSessionId: info.PlaySessionId,
			streamOffsetSeconds: startSeconds,
			initialSeekSeconds: 0,
			durationSeconds,
			seekRestartsStream: true,
		};
	}

	throw new PlaybackError('This item can neither be played directly nor converted by the server.');
}

/**
 * The profile for streams whose audio and video must start together.
 *
 * When the server starts a stream part-way through, what it copies starts at the
 * keyframe before the requested position, and what it re-encodes starts exactly
 * there. Vega's player can't cope with a large gap between them: when the audio
 * comes first (copied audio, burned-in video) it crashes, and when the video runs
 * more than about 5 seconds ahead (copied video, converted audio) it waits for
 * audio forever, because it only buffers 5 seconds. Keeping the original
 * timestamps (CopyTimestamps) and re-encoding both makes them start together.
 * Checked against Jellyfin 12.4. Used for burned-in subtitles, and to retry a
 * stalled stream with the video re-encoded.
 */
export function startsInStepProfile(profile: DeviceProfile): DeviceProfile {
	return {
		...profile,
		TranscodingProfiles: profile.TranscodingProfiles.map((t) => (t.Type === 'Video' ? { ...t, CopyTimestamps: true } : t)),
	};
}

/** The audio track a player uses when it plays the file as it is: the file's default track, or the first. */
export function fileDefaultAudioIndex(source: MediaSourceInfo | undefined): number | undefined {
	const audio = (source?.MediaStreams ?? []).filter((stream) => stream.Type === 'Audio');
	return (audio.find((stream) => stream.IsDefault) ?? audio[0])?.Index;
}

/**
 * Asks the server how to play an item and returns a ready-to-load session.
 *
 * The file is played as it is when possible. The server is asked to repackage
 * or convert it instead when it has audio this device can't decode, when the
 * chosen audio track isn't the file's default (the player always plays the
 * default track of a file), or when a subtitle track is to be burned in.
 */
export async function startPlayback(
	api: JellyfinApi,
	item: BaseItem,
	profile: DeviceProfile,
	options: {
		startSeconds?: number;
		mediaSourceId?: string;
		audioStreamIndex?: number;
		burnSubtitleIndex?: number;
		/**
		 * Re-encode the video too, so a stream that starts part-way through begins
		 * exactly there. See startsInStep. Used when a stream with copied video stalls.
		 */
		reencodeVideo?: boolean;
	} = {},
): Promise<PlaybackSession> {
	const startSeconds = Math.max(0, options.startSeconds ?? 0);
	const burning = options.burnSubtitleIndex !== undefined;
	const inStep = burning || options.reencodeVideo === true;
	if (inStep) {
		profile = startsInStepProfile(profile);
	}
	const request = {
		startTimeTicks: secondsToTicks(startSeconds),
		mediaSourceId: options.mediaSourceId,
		audioStreamIndex: options.audioStreamIndex,
		// -1 means no subtitles from the server: the app draws text subtitles itself.
		subtitleStreamIndex: options.burnSubtitleIndex ?? -1,
		// See startsInStepProfile.
		allowAudioStreamCopy: inStep ? false : undefined,
		allowVideoStreamCopy: options.reencodeVideo ? false : undefined,
	};
	let info = await api.getPlaybackInfo(item.Id, profile, request);
	const offered = info.MediaSources?.[0];
	// With no choice made yet, the server picks the audio track from the person's language settings.
	const audioStreamIndex = options.audioStreamIndex ?? offered?.DefaultAudioStreamIndex;
	const defaultSubtitleIndex = offered?.DefaultSubtitleStreamIndex;
	const fileDefaultAudio = fileDefaultAudioIndex(offered);
	const needsServer =
		inStep ||
		(audioStreamIndex !== undefined && fileDefaultAudio !== undefined && audioStreamIndex !== fileDefaultAudio) ||
		(offered !== undefined && directPlayProblem(profile, offered, audioStreamIndex) !== null);
	if (offered?.SupportsDirectPlay && needsServer) {
		// Ask again without direct play, so the server converts only what's needed (usually just the audio).
		info = await api.getPlaybackInfo(item.Id, profile, {
			...request,
			audioStreamIndex,
			mediaSourceId: request.mediaSourceId ?? offered.Id,
			enableDirectPlay: false,
		});
	}
	const session = chooseStream(api, item.Id, info, startSeconds);
	if (!session.durationSeconds) {
		session.durationSeconds = ticksToSeconds(item.RunTimeTicks);
	}
	session.audioStreamIndex = audioStreamIndex;
	session.burnedSubtitleIndex = options.burnSubtitleIndex;
	session.keepsVideoTimestamps = inStep && session.seekRestartsStream;
	session.videoReencoded = options.reencodeVideo === true;
	session.defaultSubtitleIndex = defaultSubtitleIndex !== undefined && defaultSubtitleIndex >= 0 ? defaultSubtitleIndex : undefined;
	return session;
}

/** Where to start an item: its saved position, unless it's nearly finished or the person chose to start over. */
export function resumePositionSeconds(item: BaseItem, startOver = false): number {
	if (startOver) {
		return 0;
	}
	const position = ticksToSeconds(item.UserData?.PlaybackPositionTicks);
	const duration = ticksToSeconds(item.RunTimeTicks);
	if (position < 5) {
		return 0;
	}
	if (duration > 0 && position > duration - 10) {
		return 0;
	}
	return position;
}
