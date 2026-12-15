import { createContext, useContext } from 'react';
import type { JellyfinApi } from '../core/api';
import type { DeviceProfile } from '../core/deviceProfile';
import type { BaseItem } from '../core/types';

/** The screens of the signed-in app. Kept as plain data so the stack is easy to follow. */
export type Route =
	| { name: 'home' }
	| { name: 'library'; view: BaseItem }
	| { name: 'series'; seriesId: string; title: string }
	| { name: 'item'; itemId: string }
	| { name: 'player'; itemId: string; startOver?: boolean };

export interface AppContextValue {
	api: JellyfinApi;
	profile: DeviceProfile;
	userName: string;
	serverName?: string;
	push: (route: Route) => void;
	replace: (route: Route) => void;
	pop: () => void;
	signOut: () => void;
}

export const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
	const value = useContext(AppContext);
	if (!value) {
		throw new Error('useApp must be used inside AppContext');
	}
	return value;
}
