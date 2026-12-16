import { describe, expect, it } from 'vitest';
import { ApiError, buildQuery, JellyfinApi, normaliseServerAddress, serverAddressCandidates } from '../src/core/api';
import { buildDeviceProfile } from '../src/core/deviceProfile';

const client = { clientName: 'Test', clientVersion: '1.0', deviceName: 'Fire TV', deviceId: 'dev 1' };

function recordingFetch(responses: { status?: number; body?: unknown }[] = [{ body: {} }]) {
	const requests: { url: string; init?: RequestInit }[] = [];
	let i = 0;
	const fetchImpl = async (url: string, init?: RequestInit) => {
		requests.push({ url, init });
		const r = responses[Math.min(i++, responses.length - 1)];
		const status = r.status ?? 200;
		return new Response(r.body === undefined ? null : JSON.stringify(r.body), { status });
	};
	return { fetchImpl, requests };
}

describe('normaliseServerAddress', () => {
	it.each([
		['192.168.1.10', 'http://192.168.1.10:8096'],
		['192.168.1.10:8920', 'http://192.168.1.10:8920'],
		['jellyfin.local/', 'http://jellyfin.local:8096'],
		['media.example.com/jellyfin', 'https://media.example.com/jellyfin'],
		['https://media.example.com/', 'https://media.example.com'],
		['http://10.0.0.2:8096//', 'http://10.0.0.2:8096'],
		['  ', ''],
	])('%s -> %s', (input, expected) => {
		expect(normaliseServerAddress(input)).toBe(expected);
	});
});

describe('serverAddressCandidates', () => {
	it('tries HTTPS first for a domain name, then Jellyfin\'s usual port', () => {
		expect(serverAddressCandidates('demo.jellyfin.org/stable')).toEqual([
			'https://demo.jellyfin.org/stable',
			'http://demo.jellyfin.org:8096/stable',
			'http://demo.jellyfin.org/stable',
		]);
	});

	it('tries plain HTTP on port 8096 first for local addresses', () => {
		expect(serverAddressCandidates('192.168.1.20')).toEqual(['http://192.168.1.20:8096', 'http://192.168.1.20']);
		expect(serverAddressCandidates('nas')).toEqual(['http://nas:8096', 'http://nas']);
		expect(serverAddressCandidates('jellyfin.lan')[0]).toBe('http://jellyfin.lan:8096');
	});

	it('keeps a given port or scheme', () => {
		expect(serverAddressCandidates('media.example.com:8920')).toEqual([
			'http://media.example.com:8920',
			'https://media.example.com:8920',
		]);
		expect(serverAddressCandidates('https://media.example.com/')).toEqual(['https://media.example.com']);
		expect(serverAddressCandidates('')).toEqual([]);
	});
});

describe('buildQuery', () => {
	it('skips empty values, joins arrays and encodes', () => {
		expect(buildQuery({ a: 1, b: undefined, c: '', d: ['x', 'y'], e: 'a b', f: false })).toBe(
			'?a=1&d=x%2Cy&e=a%20b&f=false',
		);
		expect(buildQuery({})).toBe('');
	});
});

describe('JellyfinApi', () => {
	it('sends the MediaBrowser authorization header, with the token once signed in', async () => {
		const { fetchImpl, requests } = recordingFetch([{ body: { Items: [], TotalRecordCount: 0 } }]);
		const api = new JellyfinApi('http://server:8096', client, fetchImpl);
		expect(api.authorizationHeader()).toBe(
			'MediaBrowser Client="Test", Device="Fire%20TV", DeviceId="dev%201", Version="1.0"',
		);
		api.setSession('user1', 'tok');
		await api.getUserViews();
		const headers = requests[0].init?.headers as Record<string, string>;
		expect(headers.Authorization).toContain('Token="tok"');
		expect(requests[0].url).toBe('http://server:8096/UserViews?userId=user1');
	});

	it('posts credentials as JSON', async () => {
		const { fetchImpl, requests } = recordingFetch([
			{ body: { User: { Id: 'u', Name: 'n' }, AccessToken: 't', ServerId: 's' } },
		]);
		const api = new JellyfinApi('http://server:8096', client, fetchImpl);
		const result = await api.authenticateByName('john', 'secret');
		expect(result.AccessToken).toBe('t');
		expect(requests[0].init?.method).toBe('POST');
		expect(JSON.parse(String(requests[0].init?.body))).toEqual({ Username: 'john', Pw: 'secret' });
	});

	it('throws ApiError with the status on failure', async () => {
		const { fetchImpl } = recordingFetch([{ status: 401 }]);
		const api = new JellyfinApi('http://server:8096', client, fetchImpl);
		await expect(api.authenticateByName('a', 'b')).rejects.toMatchObject({ status: 401 });
		await expect(api.authenticateByName('a', 'b')).rejects.toBeInstanceOf(ApiError);
	});

	it('handles empty 204 responses from reporting endpoints', async () => {
		const { fetchImpl, requests } = recordingFetch([{ status: 204 }]);
		const api = new JellyfinApi('http://server:8096', client, fetchImpl);
		api.setSession('u', 't');
		await api.reportPlaybackProgress({
			itemId: 'i',
			mediaSourceId: 'm',
			playSessionId: 'p',
			positionTicks: 12.6,
			isPaused: false,
			playMethod: 'DirectPlay',
			eventName: 'TimeUpdate',
		});
		const body = JSON.parse(String(requests[0].init?.body));
		expect(body).toMatchObject({ ItemId: 'i', PositionTicks: 13, EventName: 'TimeUpdate', PlayMethod: 'DirectPlay' });
		expect(requests[0].url).toBe('http://server:8096/Sessions/Playing/Progress');
	});

	it('requests PlaybackInfo with the device profile', async () => {
		const { fetchImpl, requests } = recordingFetch([{ body: { MediaSources: [], PlaySessionId: 'p' } }]);
		const api = new JellyfinApi('http://server:8096', client, fetchImpl);
		api.setSession('u', 't');
		const profile = buildDeviceProfile();
		await api.getPlaybackInfo('item', profile, { startTimeTicks: 50, subtitleStreamIndex: -1 });
		const body = JSON.parse(String(requests[0].init?.body));
		expect(requests[0].url).toBe('http://server:8096/Items/item/PlaybackInfo?userId=u');
		expect(body.DeviceProfile.Name).toBe(profile.Name);
		expect(body.StartTimeTicks).toBe(50);
		expect(body.SubtitleStreamIndex).toBe(-1);
	});

	it('builds direct play and image URLs', () => {
		const api = new JellyfinApi('http://server:8096', client);
		api.setSession('u', 'tok');
		expect(api.directPlayUrl('item', 'src', 'sess', 'etag')).toBe(
			'http://server:8096/Videos/item/stream?static=true&mediaSourceId=src&playSessionId=sess&deviceId=dev%201&tag=etag&ApiKey=tok&api_key=tok',
		);
		expect(api.imageUrl('item', 'Primary', { tag: 'abc', maxHeight: 300 })).toBe(
			'http://server:8096/Items/item/Images/Primary?tag=abc&maxHeight=300&quality=90',
		);
		expect(api.absoluteUrl('/videos/x/stream.ts?a=1')).toBe('http://server:8096/videos/x/stream.ts?a=1');
	});

	it('puts the token in trickplay URLs as ApiKey, which new servers require', () => {
		const api = new JellyfinApi('http://server:8096', client);
		api.setSession('u', 'tok');
		expect(api.trickplayTileUrl('item', 'src', 320, 2)).toBe(
			'http://server:8096/Videos/item/Trickplay/320/2.jpg?mediaSourceId=src&ApiKey=tok&api_key=tok',
		);
	});
});
