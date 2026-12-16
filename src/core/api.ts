import type {
	AuthenticationResult,
	BaseItem,
	ItemsResult,
	PlaybackInfoResponse,
	PlayMethod,
	PublicSystemInfo,
	QuickConnectResult,
} from './types';
import type { DeviceProfile } from './deviceProfile';

export interface ClientInfo {
	clientName: string;
	clientVersion: string;
	deviceName: string;
	deviceId: string;
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export class ApiError extends Error {
	constructor(
		message: string,
		readonly status: number,
	) {
		super(message);
		this.name = 'ApiError';
	}
}

type QueryValue = string | number | boolean | undefined | null | string[];

/** Builds a query string, skipping empty values. Avoids URL/URLSearchParams, which are incomplete on React Native. */
export function buildQuery(params: Record<string, QueryValue>): string {
	const parts: string[] = [];
	for (const [key, value] of Object.entries(params)) {
		if (value === undefined || value === null || value === '') {
			continue;
		}
		const text = Array.isArray(value) ? value.join(',') : String(value);
		if (text === '') {
			continue;
		}
		parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(text)}`);
	}
	return parts.length ? `?${parts.join('&')}` : '';
}

/**
 * The addresses to try for what a person types as their server, best first.
 *
 * - With a scheme (http:// or https://), exactly that.
 * - With a port, http:// then https:// on that port.
 * - A local address (an IP, localhost, a name without dots, or .local, .lan,
 *   .home, .internal) is usually plain Jellyfin on port 8096.
 * - A domain name is usually behind a reverse proxy with HTTPS, such as
 *   demo.jellyfin.org/stable, so https:// comes first.
 *
 * Trailing slashes are removed; a path (for a server under /jellyfin) is kept.
 */
export function serverAddressCandidates(input: string): string[] {
	const address = input.trim().replace(/\/+$/, '');
	if (!address) {
		return [];
	}
	if (/^https?:\/\//i.test(address)) {
		return [address];
	}
	const slash = address.indexOf('/');
	const host = slash === -1 ? address : address.slice(0, slash);
	const path = slash === -1 ? '' : address.slice(slash);
	if (/:\d+$/.test(host)) {
		return [`http://${host}${path}`, `https://${host}${path}`];
	}
	const name = host.toLowerCase();
	const local =
		/^\d{1,3}(\.\d{1,3}){3}$/.test(name) ||
		name === 'localhost' ||
		!name.includes('.') ||
		/\.(local|lan|home|internal)$/.test(name);
	if (local) {
		return [`http://${host}:8096${path}`, `http://${host}${path}`];
	}
	return [`https://${host}${path}`, `http://${host}:8096${path}`, `http://${host}${path}`];
}

/** The most likely address for what a person types; see serverAddressCandidates. */
export function normaliseServerAddress(input: string): string {
	return serverAddressCandidates(input)[0] ?? '';
}

/** Fields requested for every item list, so cards can show progress and watched state. */
const LIST_FIELDS = ['PrimaryImageAspectRatio', 'Overview', 'ProductionYear', 'ParentId'];

export class JellyfinApi {
	private token: string | null = null;
	private userId: string | null = null;

	constructor(
		readonly serverUrl: string,
		private readonly client: ClientInfo,
		private readonly fetchImpl: FetchLike = (url, init) => fetch(url, init),
	) {}

	setSession(userId: string, token: string): void {
		this.userId = userId;
		this.token = token;
	}

	clearSession(): void {
		this.userId = null;
		this.token = null;
	}

	get accessToken(): string | null {
		return this.token;
	}

	get currentUserId(): string {
		if (!this.userId) {
			throw new Error('Not signed in');
		}
		return this.userId;
	}

	get deviceId(): string {
		return this.client.deviceId;
	}

	authorizationHeader(): string {
		const quote = (value: string) => `"${encodeURIComponent(value)}"`;
		const parts = [
			`Client=${quote(this.client.clientName)}`,
			`Device=${quote(this.client.deviceName)}`,
			`DeviceId=${quote(this.client.deviceId)}`,
			`Version=${quote(this.client.clientVersion)}`,
		];
		if (this.token) {
			parts.push(`Token=${quote(this.token)}`);
		}
		return `MediaBrowser ${parts.join(', ')}`;
	}

	private async request<T>(
		method: 'GET' | 'POST' | 'DELETE',
		path: string,
		options: { query?: Record<string, QueryValue>; body?: unknown; expectJson?: boolean } = {},
	): Promise<T> {
		const url = `${this.serverUrl}${path}${buildQuery(options.query ?? {})}`;
		const headers: Record<string, string> = {
			Authorization: this.authorizationHeader(),
			Accept: 'application/json',
		};
		let body: string | undefined;
		if (options.body !== undefined) {
			headers['Content-Type'] = 'application/json';
			body = JSON.stringify(options.body);
		}
		const response = await this.fetchImpl(url, { method, headers, body });
		if (!response.ok) {
			throw new ApiError(`${method} ${path} failed with HTTP ${response.status}`, response.status);
		}
		if (options.expectJson === false || response.status === 204) {
			return undefined as T;
		}
		const text = await response.text();
		return (text ? JSON.parse(text) : undefined) as T;
	}

	// ----- Server and sign-in -----

	getPublicSystemInfo(): Promise<PublicSystemInfo> {
		return this.request('GET', '/System/Info/Public');
	}

	authenticateByName(username: string, password: string): Promise<AuthenticationResult> {
		return this.request('POST', '/Users/AuthenticateByName', { body: { Username: username, Pw: password } });
	}

	async isQuickConnectEnabled(): Promise<boolean> {
		try {
			return Boolean(await this.request<boolean>('GET', '/QuickConnect/Enabled'));
		} catch {
			return false;
		}
	}

	initiateQuickConnect(): Promise<QuickConnectResult> {
		return this.request('POST', '/QuickConnect/Initiate');
	}

	getQuickConnectState(secret: string): Promise<QuickConnectResult> {
		return this.request('GET', '/QuickConnect/Connect', { query: { secret } });
	}

	authenticateWithQuickConnect(secret: string): Promise<AuthenticationResult> {
		return this.request('POST', '/Users/AuthenticateWithQuickConnect', { body: { Secret: secret } });
	}

	async signOut(): Promise<void> {
		try {
			await this.request('POST', '/Sessions/Logout', { expectJson: false });
		} finally {
			this.clearSession();
		}
	}

	// ----- Browsing -----

	getUserViews(): Promise<ItemsResult> {
		return this.request('GET', '/UserViews', { query: { userId: this.currentUserId } });
	}

	getResumeItems(limit = 20): Promise<ItemsResult> {
		return this.request('GET', '/UserItems/Resume', {
			query: {
				userId: this.currentUserId,
				limit,
				mediaTypes: 'Video',
				fields: LIST_FIELDS,
				enableImageTypes: ['Primary', 'Backdrop', 'Thumb'],
				imageTypeLimit: 1,
			},
		});
	}

	getNextUp(options: { limit?: number; seriesId?: string; enableResumable?: boolean } = {}): Promise<ItemsResult> {
		return this.request('GET', '/Shows/NextUp', {
			query: {
				userId: this.currentUserId,
				limit: options.limit ?? 20,
				seriesId: options.seriesId,
				fields: LIST_FIELDS,
				enableImageTypes: ['Primary', 'Backdrop', 'Thumb'],
				imageTypeLimit: 1,
				// The home screen lists part-watched episodes under Continue Watching instead.
				enableResumable: options.enableResumable ?? false,
				disableFirstEpisode: false,
			},
		});
	}

	getLatest(parentId: string, limit = 20): Promise<BaseItem[]> {
		return this.request('GET', '/Items/Latest', {
			query: { userId: this.currentUserId, parentId, limit, fields: LIST_FIELDS, imageTypeLimit: 1 },
		});
	}

	getItems(options: {
		parentId?: string;
		includeItemTypes?: string[];
		recursive?: boolean;
		sortBy?: string[];
		sortOrder?: 'Ascending' | 'Descending';
		startIndex?: number;
		limit?: number;
		searchTerm?: string;
	}): Promise<ItemsResult> {
		return this.request('GET', '/Items', {
			query: {
				userId: this.currentUserId,
				parentId: options.parentId,
				includeItemTypes: options.includeItemTypes,
				recursive: options.recursive,
				sortBy: options.sortBy ?? ['SortName'],
				sortOrder: options.sortOrder ?? 'Ascending',
				startIndex: options.startIndex,
				limit: options.limit,
				searchTerm: options.searchTerm,
				fields: LIST_FIELDS,
				imageTypeLimit: 1,
			},
		});
	}

	getItem(itemId: string): Promise<BaseItem> {
		return this.request('GET', `/Items/${encodeURIComponent(itemId)}`, {
			query: { userId: this.currentUserId },
		});
	}

	getSeasons(seriesId: string): Promise<ItemsResult> {
		return this.request('GET', `/Shows/${encodeURIComponent(seriesId)}/Seasons`, {
			query: { userId: this.currentUserId, fields: LIST_FIELDS },
		});
	}

	getEpisodes(seriesId: string, options: { seasonId?: string; startItemId?: string; limit?: number } = {}): Promise<ItemsResult> {
		return this.request('GET', `/Shows/${encodeURIComponent(seriesId)}/Episodes`, {
			query: {
				userId: this.currentUserId,
				seasonId: options.seasonId,
				startItemId: options.startItemId,
				limit: options.limit,
				fields: [...LIST_FIELDS, 'Overview'],
			},
		});
	}

	setPlayed(itemId: string, played: boolean): Promise<unknown> {
		return this.request(played ? 'POST' : 'DELETE', `/UserPlayedItems/${encodeURIComponent(itemId)}`, {
			query: { userId: this.currentUserId },
		});
	}

	// ----- Images -----

	imageUrl(
		itemId: string,
		type: 'Primary' | 'Backdrop' | 'Thumb' | 'Logo',
		options: { tag?: string; maxWidth?: number; maxHeight?: number; index?: number } = {},
	): string {
		const index = options.index !== undefined ? `/${options.index}` : '';
		return `${this.serverUrl}/Items/${encodeURIComponent(itemId)}/Images/${type}${index}${buildQuery({
			tag: options.tag,
			maxWidth: options.maxWidth,
			maxHeight: options.maxHeight,
			quality: 90,
		})}`;
	}

	trickplayTileUrl(itemId: string, mediaSourceId: string, width: number, tileIndex: number): string {
		return `${this.serverUrl}/Videos/${encodeURIComponent(itemId)}/Trickplay/${width}/${tileIndex}.jpg${buildQuery({
			mediaSourceId,
			...this.tokenQuery(),
		})}`;
	}

	/**
	 * The token for URLs the player or image loader fetch, where we can't add the
	 * Authorization header. Jellyfin 10.11 and later accept ApiKey and, with legacy
	 * authorization switched off (the default on new servers), ignore api_key, which
	 * gave 401s for trickplay tiles. api_key is kept for older servers.
	 */
	private tokenQuery(): { ApiKey: string | null; api_key: string | null } {
		return { ApiKey: this.token, api_key: this.token };
	}

	// ----- Playback -----

	getPlaybackInfo(
		itemId: string,
		profile: DeviceProfile,
		options: {
			startTimeTicks?: number;
			mediaSourceId?: string;
			audioStreamIndex?: number;
			subtitleStreamIndex?: number;
			maxStreamingBitrate?: number;
			enableDirectPlay?: boolean;
			enableDirectStream?: boolean;
			allowAudioStreamCopy?: boolean;
			allowVideoStreamCopy?: boolean;
		} = {},
	): Promise<PlaybackInfoResponse> {
		return this.request('POST', `/Items/${encodeURIComponent(itemId)}/PlaybackInfo`, {
			query: { userId: this.currentUserId },
			body: {
				UserId: this.currentUserId,
				DeviceProfile: profile,
				StartTimeTicks: options.startTimeTicks ?? 0,
				MediaSourceId: options.mediaSourceId,
				AudioStreamIndex: options.audioStreamIndex,
				SubtitleStreamIndex: options.subtitleStreamIndex,
				MaxStreamingBitrate: options.maxStreamingBitrate ?? profile.MaxStreamingBitrate,
				EnableDirectPlay: options.enableDirectPlay ?? true,
				EnableDirectStream: options.enableDirectStream ?? true,
				EnableTranscoding: true,
				AllowVideoStreamCopy: options.allowVideoStreamCopy ?? true,
				AllowAudioStreamCopy: options.allowAudioStreamCopy ?? true,
				AutoOpenLiveStream: true,
			},
		});
	}

	/**
	 * Downloads a text subtitle track as WebVTT. The server converts SRT, ASS,
	 * mov_text and external files to WebVTT, so the app only has to read one format.
	 */
	async getSubtitleVtt(itemId: string, mediaSourceId: string, streamIndex: number): Promise<string> {
		const path = `/Videos/${encodeURIComponent(itemId)}/${encodeURIComponent(mediaSourceId)}/Subtitles/${streamIndex}/Stream.vtt`;
		const response = await this.fetchImpl(`${this.serverUrl}${path}`, {
			method: 'GET',
			headers: { Authorization: this.authorizationHeader(), Accept: 'text/vtt, text/plain, */*' },
		});
		if (!response.ok) {
			throw new ApiError(`GET ${path} failed with HTTP ${response.status}`, response.status);
		}
		return response.text();
	}

	directPlayUrl(itemId: string, mediaSourceId: string, playSessionId: string, eTag?: string): string {
		return `${this.serverUrl}/Videos/${encodeURIComponent(itemId)}/stream${buildQuery({
			static: true,
			mediaSourceId,
			playSessionId,
			deviceId: this.client.deviceId,
			tag: eTag,
			...this.tokenQuery(),
		})}`;
	}

	/** TranscodingUrl from the server is relative and already carries the api key. */
	absoluteUrl(relative: string): string {
		return relative.startsWith('http') ? relative : `${this.serverUrl}${relative.startsWith('/') ? '' : '/'}${relative}`;
	}

	reportPlaybackStart(report: PlaybackReport): Promise<void> {
		return this.request('POST', '/Sessions/Playing', { body: toReportBody(report), expectJson: false });
	}

	reportPlaybackProgress(report: PlaybackReport & { eventName?: string }): Promise<void> {
		return this.request('POST', '/Sessions/Playing/Progress', {
			body: { ...toReportBody(report), EventName: report.eventName },
			expectJson: false,
		});
	}

	reportPlaybackStopped(report: PlaybackReport): Promise<void> {
		return this.request('POST', '/Sessions/Playing/Stopped', { body: toReportBody(report), expectJson: false });
	}

}

export interface PlaybackReport {
	itemId: string;
	mediaSourceId: string;
	playSessionId: string;
	positionTicks: number;
	isPaused: boolean;
	playMethod: PlayMethod;
	audioStreamIndex?: number;
	subtitleStreamIndex?: number;
}

function toReportBody(report: PlaybackReport) {
	return {
		ItemId: report.itemId,
		MediaSourceId: report.mediaSourceId,
		PlaySessionId: report.playSessionId,
		PositionTicks: Math.max(0, Math.round(report.positionTicks)),
		IsPaused: report.isPaused,
		IsMuted: false,
		PlayMethod: report.playMethod,
		AudioStreamIndex: report.audioStreamIndex,
		SubtitleStreamIndex: report.subtitleStreamIndex,
		CanSeek: true,
	};
}
