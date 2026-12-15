import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, Image, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '@amazon-devices/react-native-kepler';
import { backdropImage, episodeCode, isWatched, landscapeImage, progressFraction } from '../../core/display';
import { formatRuntime } from '../../core/time';
import type { BaseItem } from '../../core/types';
import { FocusButton } from '../components/FocusButton';
import { describeError, ErrorView, Loading } from '../components/StatusView';
import { useApp } from '../navigation';
import { colors, font, px, space } from '../theme';
import { useAsync } from '../useAsync';

interface SeriesData {
	series: BaseItem;
	seasons: BaseItem[];
	nextUp: BaseItem | null;
}

export function SeriesScreen({ seriesId, refreshKey }: { seriesId: string; refreshKey: number }) {
	const { api, push } = useApp();
	const { data, error, loading, reload } = useAsync<SeriesData>(async () => {
		const [series, seasons, nextUp] = await Promise.all([
			api.getItem(seriesId),
			api.getSeasons(seriesId),
			api.getNextUp({ seriesId, limit: 1, enableResumable: true }),
		]);
		return { series, seasons: seasons.Items, nextUp: nextUp.Items[0] ?? null };
	}, [api, seriesId, refreshKey]);

	const [seasonId, setSeasonId] = useState<string | null>(null);

	// Open on the season you're up to.
	useEffect(() => {
		if (data && !seasonId) {
			setSeasonId(data.nextUp?.SeasonId ?? data.seasons[0]?.Id ?? null);
		}
	}, [data, seasonId]);

	const episodes = useAsync<BaseItem[]>(
		async () => (seasonId ? (await api.getEpisodes(seriesId, { seasonId })).Items : []),
		[api, seriesId, seasonId, refreshKey],
	);

	const play = useCallback((episode: BaseItem) => push({ name: 'player', itemId: episode.Id }), [push]);

	if (loading && !data) {
		return <Loading />;
	}
	if (error && !data) {
		return <ErrorView message={describeError(error)} onRetry={reload} />;
	}
	if (!data) {
		return null;
	}

	const backdrop = backdropImage(api, data.series);
	const nextUpLabel = data.nextUp
		? `${progressFraction(data.nextUp) ? 'Resume' : 'Play'} ${episodeCode(data.nextUp)}`.trim()
		: null;

	return (
		<View style={styles.screen}>
			{backdrop && <Image source={{ uri: backdrop }} style={styles.backdrop} resizeMode="cover" />}
			<View style={styles.shade} />
			<View style={styles.header}>
				<Text style={styles.title} numberOfLines={1}>
					{data.series.Name}
				</Text>
				<Text style={styles.meta}>
					{[data.series.ProductionYear, data.series.OfficialRating].filter(Boolean).join('  ·  ')}
				</Text>
				{nextUpLabel && data.nextUp && (
					<View style={styles.actions}>
						<FocusButton label={nextUpLabel} onPress={() => play(data.nextUp as BaseItem)} hasTVPreferredFocus />
						<Text style={styles.nextName} numberOfLines={1}>
							{data.nextUp.Name}
						</Text>
					</View>
				)}
			</View>
			<FlatList
				horizontal
				data={data.seasons}
				keyExtractor={(season) => season.Id}
				style={styles.seasonList}
				contentContainerStyle={styles.seasonContent}
				showsHorizontalScrollIndicator={false}
				renderItem={({ item: season }) => (
					<Pressable
						accessibilityRole="tab"
						accessibilityState={{ selected: season.Id === seasonId }}
						onFocus={() => setSeasonId(season.Id)}
						onPress={() => setSeasonId(season.Id)}
						style={({ focused }) => [
							styles.seasonTab,
							season.Id === seasonId && styles.seasonSelected,
							focused && styles.seasonFocused,
						]}
					>
						{({ focused }) => (
							<Text style={[styles.seasonText, focused && styles.seasonTextFocused]}>
								{season.Name}
								{isWatched(season) ? '  ✓' : ''}
							</Text>
						)}
					</Pressable>
				)}
			/>
			{episodes.loading && !episodes.data ? (
				<Loading />
			) : (
				<FlatList
					data={episodes.data ?? []}
					keyExtractor={(episode) => episode.Id}
					contentContainerStyle={styles.episodeContent}
					renderItem={({ item: episode, index }) => (
						<EpisodeRow
							episode={episode}
							onPress={play}
							preferredFocus={!data.nextUp && index === 0}
						/>
					)}
				/>
			)}
		</View>
	);
}

function EpisodeRow({
	episode,
	onPress,
	preferredFocus,
}: {
	episode: BaseItem;
	onPress: (episode: BaseItem) => void;
	preferredFocus: boolean;
}) {
	const { api } = useApp();
	const image = landscapeImage(api, episode, 480);
	const progress = progressFraction(episode);
	const watched = isWatched(episode);
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={`${episodeCode(episode)} ${episode.Name}${watched ? ', watched' : ''}`}
			onPress={() => onPress(episode)}
			hasTVPreferredFocus={preferredFocus}
			style={({ focused }) => [styles.episode, focused && styles.episodeFocused]}
		>
			<View style={styles.thumb}>
				{image && <Image source={{ uri: image }} style={styles.thumbImage} resizeMode="cover" />}
				{progress !== null && !watched && (
					<View style={styles.progressTrack}>
						<View style={[styles.progressFill, { width: `${Math.round(progress * 100)}%` }]} />
					</View>
				)}
			</View>
			<View style={styles.episodeText}>
				<Text style={styles.episodeTitle} numberOfLines={1}>
					{`${episode.IndexNumber ?? ''}. ${episode.Name}`}
					{watched && <Text style={styles.watched}>{'  ✓ Watched'}</Text>}
				</Text>
				<Text style={styles.episodeMeta}>{formatRuntime(episode.RunTimeTicks)}</Text>
				{episode.Overview ? (
					<Text style={styles.overview} numberOfLines={2}>
						{episode.Overview}
					</Text>
				) : null}
			</View>
		</Pressable>
	);
}

const styles = StyleSheet.create({
	screen: { flex: 1, backgroundColor: colors.background },
	backdrop: { position: 'absolute', top: 0, left: 0, right: 0, height: px(620), opacity: 0.35 },
	shade: { position: 'absolute', top: px(420), left: 0, right: 0, height: px(200), backgroundColor: colors.background, opacity: 0.6 },
	header: { paddingHorizontal: space.edge, paddingTop: space.xl },
	title: { color: colors.text, fontSize: font.hero, fontWeight: '700' },
	meta: { color: colors.textMuted, fontSize: font.body, marginTop: space.xs },
	actions: { flexDirection: 'row', alignItems: 'center', marginTop: space.md },
	nextName: { color: colors.textMuted, fontSize: font.body, marginLeft: space.md, maxWidth: px(900) },
	seasonList: { flexGrow: 0, marginTop: space.lg },
	seasonContent: { paddingHorizontal: space.edge },
	seasonTab: {
		paddingHorizontal: space.md,
		paddingVertical: space.sm,
		marginRight: space.sm,
		borderRadius: px(8),
		borderWidth: px(3),
		borderColor: 'transparent',
	},
	seasonSelected: { backgroundColor: colors.surfaceRaised },
	seasonFocused: { borderColor: colors.focusRing },
	seasonText: { color: colors.textMuted, fontSize: font.body },
	seasonTextFocused: { color: colors.text, fontWeight: '600' },
	episodeContent: { paddingHorizontal: space.edge, paddingVertical: space.md, paddingBottom: space.xl },
	episode: {
		flexDirection: 'row',
		padding: space.sm,
		marginBottom: space.sm,
		borderRadius: px(10),
		borderWidth: px(3),
		borderColor: 'transparent',
	},
	episodeFocused: { borderColor: colors.focusRing, backgroundColor: colors.surface },
	thumb: { width: px(288), height: px(162), borderRadius: px(6), overflow: 'hidden', backgroundColor: colors.surface },
	thumbImage: { width: '100%', height: '100%' },
	progressTrack: { position: 'absolute', left: 0, right: 0, bottom: 0, height: px(6), backgroundColor: 'rgba(0,0,0,0.6)' },
	progressFill: { height: '100%', backgroundColor: colors.progress },
	episodeText: { flex: 1, marginLeft: space.md, justifyContent: 'center' },
	episodeTitle: { color: colors.text, fontSize: font.large, fontWeight: '600' },
	watched: { color: colors.watched, fontSize: font.body, fontWeight: '400' },
	episodeMeta: { color: colors.textFaint, fontSize: font.small, marginTop: px(4) },
	overview: { color: colors.textMuted, fontSize: font.small, marginTop: space.xs, lineHeight: px(28) },
});
