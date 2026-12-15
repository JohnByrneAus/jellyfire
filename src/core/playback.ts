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

/** Asks the server how to play an item and returns a ready-to-load session. */
export async function startPlayback(
	api: JellyfinApi,
	item: BaseItem,
	profile: DeviceProfile,
	options: { startSeconds?: number; mediaSourceId?: string; audioStreamIndex?: number } = {},
): Promise<PlaybackSession> {
	const startSeconds = Math.max(0, options.startSeconds ?? 0);
	const request = {
		startTimeTicks: secondsToTicks(startSeconds),
		mediaSourceId: options.mediaSourceId,
		audioStreamIndex: options.audioStreamIndex,
		// Subtitles come in a later stage; asking for none avoids the server burning them in.
		subtitleStreamIndex: -1,
	};
	let info = await api.getPlaybackInfo(item.Id, profile, request);
	const offered = info.MediaSources?.[0];
	if (offered?.SupportsDirectPlay && directPlayProblem(profile, offered, options.audioStreamIndex)) {
		// The server offered the file as-is, but it has something this device can't decode. Ask again
		// without direct play so the server converts only what's needed (usually just the audio).
		info = await api.getPlaybackInfo(item.Id, profile, {
			...request,
			mediaSourceId: request.mediaSourceId ?? offered.Id,
			enableDirectPlay: false,
		});
	}
	const session = chooseStream(api, item.Id, info, startSeconds);
	if (!session.durationSeconds) {
		session.durationSeconds = ticksToSeconds(item.RunTimeTicks);
	}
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
