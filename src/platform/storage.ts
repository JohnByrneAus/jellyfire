import AsyncStorage from '@amazon-devices/react-native-async-storage__async-storage';

/** What the app remembers between launches. */
export interface SavedSession {
	serverUrl: string;
	serverName?: string;
	userId: string;
	userName: string;
	accessToken: string;
}

const KEYS = {
	deviceId: 'device_id',
	session: 'session',
	lastServer: 'last_server',
};

export async function getDeviceId(): Promise<string> {
	const existing = await AsyncStorage.getItem(KEYS.deviceId);
	if (existing) {
		return existing;
	}
	// Jellyfin uses this to tell devices apart in its dashboard; it only needs to be unique and stable.
	const id = `vega-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
	await AsyncStorage.setItem(KEYS.deviceId, id);
	return id;
}

export async function loadSession(): Promise<SavedSession | null> {
	const raw = await AsyncStorage.getItem(KEYS.session);
	if (!raw) {
		return null;
	}
	try {
		const parsed = JSON.parse(raw) as SavedSession;
		return parsed.serverUrl && parsed.accessToken && parsed.userId ? parsed : null;
	} catch {
		return null;
	}
}

export async function saveSession(session: SavedSession): Promise<void> {
	await AsyncStorage.setItem(KEYS.session, JSON.stringify(session));
	await AsyncStorage.setItem(KEYS.lastServer, session.serverUrl);
}

export async function clearSession(): Promise<void> {
	await AsyncStorage.removeItem(KEYS.session);
}

export async function getLastServer(): Promise<string> {
	return (await AsyncStorage.getItem(KEYS.lastServer)) ?? '';
}

export async function setLastServer(url: string): Promise<void> {
	await AsyncStorage.setItem(KEYS.lastServer, url);
}
