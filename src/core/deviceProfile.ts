/**
 * The device profile tells the Jellyfin server what this device can play, so
 * the server can decide whether to send the file as-is (direct play), repackage
 * it (direct stream) or convert it (transcode).
 *
 * Vega's media player in URL mode plays plain files such as MP4, MKV, MOV and
 * MPEG-TS. Adaptive streaming (HLS) needs a separate JavaScript player, so
 * transcodes are requested as a single progressive MPEG-TS stream instead.
 *
 * The codec lists are deliberately conservative. A codec claimed here but not
 * supported by the hardware gives a black screen instead of a transcode, so
 * extra codecs are opt-in until they've been tested on a real device.
 */

export interface DirectPlayProfile {
	Container: string;
	Type: 'Video' | 'Audio';
	VideoCodec?: string;
	AudioCodec?: string;
}

export interface TranscodingProfile {
	Container: string;
	Type: 'Video' | 'Audio';
	VideoCodec?: string;
	AudioCodec?: string;
	Protocol: 'http' | 'hls';
	Context: 'Streaming' | 'Static';
	MaxAudioChannels?: string;
	CopyTimestamps?: boolean;
	BreakOnNonKeyFrames?: boolean;
}

export interface SubtitleProfile {
	Format: string;
	Method: 'Encode' | 'Embed' | 'External' | 'Hls' | 'Drop';
}

export interface DeviceProfile {
	Name: string;
	MaxStreamingBitrate: number;
	MaxStaticBitrate: number;
	MusicStreamingTranscodingBitrate: number;
	DirectPlayProfiles: DirectPlayProfile[];
	TranscodingProfiles: TranscodingProfile[];
	ContainerProfiles: unknown[];
	CodecProfiles: unknown[];
	SubtitleProfiles: SubtitleProfile[];
}

export interface ProfileOptions {
	/** Bits per second. Defaults to 120 Mbps, suitable for a home network. */
	maxBitrate?: number;
	/** Extra video codecs to direct play, once tested on the device (for example 'vp9', 'av1'). */
	extraVideoCodecs?: string[];
	/**
	 * Extra audio codecs to direct play. Use 'ac3' and 'eac3' only when the TV or
	 * receiver takes Dolby Digital over HDMI: the Fire TV always sends them as
	 * passthrough, and when the output refuses them the video doesn't start.
	 */
	extraAudioCodecs?: string[];
	/** Maximum audio channels for transcoded audio. 6 keeps 5.1 surround. */
	maxAudioChannels?: number;
}

export const DEFAULT_VIDEO_CODECS = ['h264', 'hevc'];
// No AC3 or E-AC3: see extraAudioCodecs. Without them the server converts only the audio, to AAC.
export const DEFAULT_AUDIO_CODECS = ['aac', 'mp3', 'flac', 'opus', 'vorbis', 'mp2'];

/** Splits a profile's comma-separated list into lower-case names. */
function list(value: string | undefined): string[] {
	return (value ?? '')
		.split(',')
		.map((part) => part.trim().toLowerCase())
		.filter(Boolean);
}

/**
 * Checks a file against our own direct play rules. Some server versions only
 * compare the container and video codec, and would send audio the device can't
 * decode (DTS, TrueHD), which plays as silence. Returns why it can't play, or null.
 */
export function directPlayProblem(
	profile: DeviceProfile,
	source: { Container?: string; MediaStreams?: { Index: number; Type: string; Codec?: string }[] },
	audioStreamIndex?: number,
): string | null {
	const containers = list(source.Container);
	const streams = source.MediaStreams ?? [];
	const video = streams.find((stream) => stream.Type === 'Video');
	const audioStreams = streams.filter((stream) => stream.Type === 'Audio');
	const audio =
		audioStreamIndex !== undefined
			? audioStreams.find((stream) => stream.Index === audioStreamIndex)
			: (audioStreams.find((stream) => (stream as { IsDefault?: boolean }).IsDefault) ?? audioStreams[0]);
	const videoProfiles = profile.DirectPlayProfiles.filter((p) => p.Type === 'Video');
	const matching = videoProfiles.filter((p) => list(p.Container).some((c) => containers.includes(c)));
	if (matching.length === 0) {
		return `container ${source.Container ?? 'unknown'}`;
	}
	if (video?.Codec && !matching.some((p) => list(p.VideoCodec).includes(video.Codec!.toLowerCase()))) {
		return `video codec ${video.Codec}`;
	}
	if (audio?.Codec && !matching.some((p) => list(p.AudioCodec).includes(audio.Codec!.toLowerCase()))) {
		return `audio codec ${audio.Codec}`;
	}
	return null;
}

export function buildDeviceProfile(options: ProfileOptions = {}): DeviceProfile {
	const maxBitrate = options.maxBitrate ?? 120_000_000;
	const videoCodecs = [...DEFAULT_VIDEO_CODECS, ...(options.extraVideoCodecs ?? [])].join(',');
	const audioCodecs = [...DEFAULT_AUDIO_CODECS, ...(options.extraAudioCodecs ?? [])].join(',');
	const channels = String(options.maxAudioChannels ?? 6);

	return {
		Name: 'Jellyfin Client for Vega',
		MaxStreamingBitrate: maxBitrate,
		MaxStaticBitrate: maxBitrate,
		MusicStreamingTranscodingBitrate: 384_000,
		DirectPlayProfiles: [
			{ Container: 'mkv,mp4,m4v,mov,ts,mpegts', Type: 'Video', VideoCodec: videoCodecs, AudioCodec: audioCodecs },
			{ Container: 'mp3', Type: 'Audio', AudioCodec: 'mp3' },
			{ Container: 'flac', Type: 'Audio', AudioCodec: 'flac' },
			{ Container: 'm4a,mp4', Type: 'Audio', AudioCodec: 'aac' },
			{ Container: 'ogg', Type: 'Audio', AudioCodec: 'vorbis,opus' },
		],
		TranscodingProfiles: [
			{
				// Copy HEVC/H.264 video where possible and only convert what the device can't play.
				Container: 'ts',
				Type: 'Video',
				VideoCodec: 'h264,hevc',
				// AAC only. Tested on a Fire TV Stick 4K Select: AC3 in a converted MPEG-TS
				// stream goes to HDMI passthrough without channel or rate information, the
				// audio output rejects it and the player stops without an error event.
				AudioCodec: 'aac',
				Protocol: 'http',
				Context: 'Streaming',
				MaxAudioChannels: channels,
				BreakOnNonKeyFrames: false,
			},
			{
				Container: 'mp3',
				Type: 'Audio',
				AudioCodec: 'mp3',
				Protocol: 'http',
				Context: 'Streaming',
				MaxAudioChannels: '2',
			},
		],
		ContainerProfiles: [],
		CodecProfiles: [],
		SubtitleProfiles: [
			// Text subtitles are fetched separately and drawn by the player.
			{ Format: 'srt', Method: 'External' },
			{ Format: 'subrip', Method: 'External' },
			{ Format: 'vtt', Method: 'External' },
			{ Format: 'webvtt', Method: 'External' },
			// Image-based and styled formats are burned into the picture by the server.
			{ Format: 'ass', Method: 'Encode' },
			{ Format: 'ssa', Method: 'Encode' },
			{ Format: 'pgssub', Method: 'Encode' },
			{ Format: 'dvdsub', Method: 'Encode' },
			{ Format: 'dvbsub', Method: 'Encode' },
		],
	};
}
