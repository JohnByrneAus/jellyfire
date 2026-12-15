import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { BaseItem } from '../../core/types';
import { FocusButton } from '../components/FocusButton';
import { ItemRow } from '../components/ItemRow';
import { describeError, ErrorView, Loading } from '../components/StatusView';
import { useApp } from '../navigation';
import { colors, font, space } from '../theme';
import { useAsync } from '../useAsync';

/** Libraries whose latest items are shown on the home screen, and the card shape used. */
const LATEST_TYPES: Record<string, 'poster' | 'square'> = { movies: 'poster', tvshows: 'poster', music: 'square' };

interface HomeData {
	resume: BaseItem[];
	nextUp: BaseItem[];
	views: BaseItem[];
	latest: { view: BaseItem; items: BaseItem[] }[];
}

export function HomeScreen({ refreshKey }: { refreshKey: number }) {
	const { api, push, signOut, userName, serverName } = useApp();

	const { data, error, loading, reload } = useAsync<HomeData>(async () => {
		const [resume, nextUp, views] = await Promise.all([api.getResumeItems(), api.getNextUp(), api.getUserViews()]);
		const latestViews = views.Items.filter((view) => view.CollectionType && view.CollectionType in LATEST_TYPES);
		const latest = await Promise.all(
			latestViews.map(async (view) => ({ view, items: await api.getLatest(view.Id, 16).catch(() => []) })),
		);
		return { resume: resume.Items, nextUp: nextUp.Items, views: views.Items, latest };
	}, [api, refreshKey]);

	// Continue Watching and Next Up start playing straight away; everything else opens its page.
	const play = useCallback((item: BaseItem) => push({ name: 'player', itemId: item.Id }), [push]);
	const open = useCallback(
		(item: BaseItem) => {
			if (item.Type === 'Series') {
				push({ name: 'series', seriesId: item.Id, title: item.Name });
			} else if (item.Type === 'CollectionFolder' || item.Type === 'UserView' || item.IsFolder) {
				push({ name: 'library', view: item });
			} else {
				push({ name: 'item', itemId: item.Id });
			}
		},
		[push],
	);

	if (loading && !data) {
		return <Loading label="Loading your libraries" />;
	}
	if (error && !data) {
		return <ErrorView message={describeError(error)} onRetry={reload} />;
	}
	if (!data) {
		return null;
	}

	const firstRow = data.resume.length ? 'resume' : data.nextUp.length ? 'nextUp' : 'views';
	return (
		<ScrollView style={styles.screen} contentContainerStyle={styles.content}>
			<View style={styles.header}>
				<Text style={styles.heading}>{serverName ?? 'Jellyfin'}</Text>
				<Text style={styles.user}>Signed in as {userName}</Text>
				<View style={styles.spacer} />
				<SignOutButton onSignOut={signOut} />
			</View>
			<ItemRow
				title="Continue Watching"
				items={data.resume}
				shape="landscape"
				onPress={play}
				preferredFocus={firstRow === 'resume'}
			/>
			<ItemRow
				title="Next Up"
				items={data.nextUp}
				shape="landscape"
				onPress={play}
				preferredFocus={firstRow === 'nextUp'}
			/>
			<ItemRow
				title="Libraries"
				items={data.views}
				shape="landscape"
				onPress={open}
				preferredFocus={firstRow === 'views'}
			/>
			{data.latest.map(({ view, items }) => (
				<ItemRow
					key={view.Id}
					title={`Latest ${view.Name}`}
					items={items}
					shape={LATEST_TYPES[view.CollectionType ?? ''] ?? 'poster'}
					onPress={open}
				/>
			))}
		</ScrollView>
	);
}

/** How long "Select again to sign out" waits for the second press. */
const CONFIRM_MS = 5000;

/**
 * Sits at the top of Home, one press of ▲ above the first row. Signing out by
 * accident means signing in again with Quick Connect or a password, so the
 * first press only asks for a second one.
 */
function SignOutButton({ onSignOut }: { onSignOut: () => void }) {
	const [confirming, setConfirming] = useState(false);
	const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

	const reset = useCallback(() => {
		if (timer.current) {
			clearTimeout(timer.current);
			timer.current = null;
		}
		setConfirming(false);
	}, []);
	useEffect(() => reset, [reset]);

	const onPress = useCallback(() => {
		if (confirming) {
			reset();
			onSignOut();
			return;
		}
		setConfirming(true);
		timer.current = setTimeout(reset, CONFIRM_MS);
	}, [confirming, onSignOut, reset]);

	return (
		<FocusButton
			label={confirming ? 'Select again to sign out' : 'Sign out'}
			variant="secondary"
			onPress={onPress}
			onBlur={reset}
		/>
	);
}

const styles = StyleSheet.create({
	screen: { flex: 1, backgroundColor: colors.background },
	content: { paddingTop: space.lg, paddingBottom: space.xl },
	header: { flexDirection: 'row', alignItems: 'center', marginHorizontal: space.edge, marginBottom: space.md },
	spacer: { flex: 1 },
	heading: { color: colors.text, fontSize: font.title, fontWeight: '700' },
	user: { color: colors.textFaint, fontSize: font.body, marginLeft: space.md },
});
