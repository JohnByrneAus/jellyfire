import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Dimensions, PixelRatio, StyleSheet, View } from 'react-native';
import { BackHandler } from '@amazon-devices/react-native-kepler';
import { JellyfinApi, type ClientInfo } from './core/api';
import { buildDeviceProfile } from './core/deviceProfile';
import * as storage from './platform/storage';
import type { SavedSession } from './platform/storage';
import { Loading } from './ui/components/StatusView';
import { AppContext, type AppContextValue, type Route } from './ui/navigation';
import { HomeScreen } from './ui/screens/HomeScreen';
import { ItemScreen } from './ui/screens/ItemScreen';
import { LibraryScreen } from './ui/screens/LibraryScreen';
import { PlayerScreen } from './ui/screens/PlayerScreen';
import { SeriesScreen } from './ui/screens/SeriesScreen';
import { SignInScreen } from './ui/screens/SignInScreen';
import { colors } from './ui/theme';

const APP_VERSION = '0.1.0';

interface StackEntry {
	key: number;
	route: Route;
	/** Bumped when the screen comes back into view, so it can refresh progress and watched marks. */
	refresh: number;
}

type Boot =
	| { state: 'loading' }
	| { state: 'signedOut'; client: ClientInfo; lastServer: string }
	| { state: 'signedIn'; client: ClientInfo; session: SavedSession };

export function App() {
	useEffect(() => {
		// Logged after startup: the device drops log lines while it's busy launching.
		const timer = setTimeout(() => {
			const w = Dimensions.get('window');
			const sc = Dimensions.get('screen');
			console.info(
				`Display: window ${w.width}x${w.height} scale ${w.scale} fontScale ${w.fontScale}; screen ${sc.width}x${sc.height} scale ${sc.scale}; PixelRatio ${PixelRatio.get()}`,
			);
		}, 8000);
		return () => clearTimeout(timer);
	}, []);
	const [boot, setBoot] = useState<Boot>({ state: 'loading' });

	useEffect(() => {
		(async () => {
			const deviceId = await storage.getDeviceId();
			const client: ClientInfo = {
				clientName: 'Jellyfire',
				clientVersion: APP_VERSION,
				deviceName: 'Fire TV (Vega)',
				deviceId,
			};
			const session = await storage.loadSession();
			if (session) {
				setBoot({ state: 'signedIn', client, session });
			} else {
				setBoot({ state: 'signedOut', client, lastServer: await storage.getLastServer() });
			}
		})().catch(() => {
			setBoot({
				state: 'signedOut',
				client: {
					clientName: 'Jellyfire',
					clientVersion: APP_VERSION,
					deviceName: 'Fire TV (Vega)',
					deviceId: 'vega-unknown',
				},
				lastServer: '',
			});
		});
	}, []);

	const onSignedIn = useCallback(
		async (session: SavedSession) => {
			if (boot.state === 'loading') {
				return;
			}
			await storage.saveSession(session);
			setBoot({ state: 'signedIn', client: boot.client, session });
		},
		[boot],
	);

	const onSignedOut = useCallback(async () => {
		if (boot.state !== 'signedIn') {
			return;
		}
		await storage.clearSession();
		setBoot({ state: 'signedOut', client: boot.client, lastServer: boot.session.serverUrl });
	}, [boot]);

	return (
		<View style={styles.root}>
			{boot.state === 'loading' && <Loading />}
			{boot.state === 'signedOut' && (
				<SignInScreen client={boot.client} initialServer={boot.lastServer} onSignedIn={onSignedIn} />
			)}
			{boot.state === 'signedIn' && (
				<SignedInApp client={boot.client} session={boot.session} onSignedOut={onSignedOut} />
			)}
		</View>
	);
}

function SignedInApp({
	client,
	session,
	onSignedOut,
}: {
	client: ClientInfo;
	session: SavedSession;
	onSignedOut: () => void;
}) {
	const api = useMemo(() => {
		const instance = new JellyfinApi(session.serverUrl, client);
		instance.setSession(session.userId, session.accessToken);
		return instance;
	}, [client, session]);
	const profile = useMemo(() => buildDeviceProfile(), []);
	const nextKey = useRef(1);
	const [stack, setStack] = useState<StackEntry[]>([{ key: 0, route: { name: 'home' }, refresh: 0 }]);

	const push = useCallback((route: Route) => {
		setStack((current) => [...current, { key: nextKey.current++, route, refresh: 0 }]);
	}, []);

	const replace = useCallback((route: Route) => {
		setStack((current) => [...current.slice(0, -1), { key: nextKey.current++, route, refresh: 0 }]);
	}, []);

	const pop = useCallback(() => {
		setStack((current) => {
			if (current.length <= 1) {
				return current;
			}
			const rest = current.slice(0, -1);
			const top = rest[rest.length - 1];
			return [...rest.slice(0, -1), { ...top, refresh: top.refresh + 1 }];
		});
	}, []);

	const signOut = useCallback(() => {
		api.signOut().catch(() => {});
		onSignedOut();
	}, [api, onSignedOut]);

	const stackRef = useRef(stack);
	stackRef.current = stack;
	useEffect(() => {
		const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
			if (stackRef.current.length > 1) {
				pop();
				return true;
			}
			return false; // Let the system leave the app.
		});
		return () => subscription.remove();
	}, [pop]);

	const context = useMemo<AppContextValue>(
		() => ({
			api,
			profile,
			userName: session.userName,
			serverName: session.serverName,
			push,
			replace,
			pop,
			signOut,
		}),
		[api, profile, session, push, replace, pop, signOut],
	);

	return (
		<AppContext.Provider value={context}>
			{stack.map((entry, index) => {
				const visible = index === stack.length - 1;
				return (
					// Screens underneath stay mounted (hidden) so going back keeps your place.
					<View key={entry.key} style={[styles.screen, !visible && styles.hidden]}>
						{renderRoute(entry)}
					</View>
				);
			})}
		</AppContext.Provider>
	);
}

function renderRoute({ route, refresh }: StackEntry) {
	switch (route.name) {
		case 'home':
			return <HomeScreen refreshKey={refresh} />;
		case 'library':
			return <LibraryScreen view={route.view} />;
		case 'series':
			return <SeriesScreen seriesId={route.seriesId} refreshKey={refresh} />;
		case 'item':
			return <ItemScreen itemId={route.itemId} refreshKey={refresh} />;
		case 'player':
			return <PlayerScreen itemId={route.itemId} startOver={route.startOver} />;
	}
}

const styles = StyleSheet.create({
	root: { flex: 1, backgroundColor: colors.background },
	screen: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.background },
	hidden: { display: 'none' },
});
