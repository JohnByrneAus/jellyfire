import React, { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { backdropImage, cardTitles, isWatched, posterImage } from '../../core/display';
import { resumePositionSeconds } from '../../core/playback';
import { formatClock, formatRuntime } from '../../core/time';
import type { BaseItem } from '../../core/types';
import { FocusButton } from '../components/FocusButton';
import { describeError, ErrorView, Loading } from '../components/StatusView';
import { useApp } from '../navigation';
import { colors, font, px, space } from '../theme';
import { useAsync } from '../useAsync';

export function ItemScreen({ itemId, refreshKey }: { itemId: string; refreshKey: number }) {
	const { api, push } = useApp();
	const { data: item, error, loading, reload } = useAsync<BaseItem>(() => api.getItem(itemId), [api, itemId, refreshKey]);
	const [watchedOverride, setWatchedOverride] = useState<boolean | null>(null);
	const [saving, setSaving] = useState(false);

	if (loading && !item) {
		return <Loading />;
	}
	if (error && !item) {
		return <ErrorView message={describeError(error)} onRetry={reload} />;
	}
	if (!item) {
		return null;
	}

	const playable = !item.IsFolder;
	const resumeAt = resumePositionSeconds(item);
	const watched = watchedOverride ?? isWatched(item);
	const backdrop = backdropImage(api, item);
	const poster = posterImage(api, item, 600);
	const { title, subtitle } = cardTitles(item);
	const meta = [
		item.ProductionYear,
		formatRuntime(item.RunTimeTicks),
		item.OfficialRating,
		item.CommunityRating ? `★ ${item.CommunityRating.toFixed(1)}` : null,
	]
		.filter(Boolean)
		.join('  ·  ');

	async function toggleWatched() {
		setSaving(true);
		try {
			await api.setPlayed(itemId, !watched);
			setWatchedOverride(!watched);
		} catch {
			// Leave the button as it was; the person can try again.
		} finally {
			setSaving(false);
		}
	}

	return (
		<View style={styles.screen}>
			{backdrop && <Image source={{ uri: backdrop }} style={styles.backdrop} resizeMode="cover" />}
			<View style={styles.shade} />
			<View style={styles.body}>
				{poster && <Image source={{ uri: poster }} style={styles.poster} resizeMode="cover" />}
				<View style={styles.details}>
					<Text style={styles.title} numberOfLines={2}>
						{title}
					</Text>
					{item.Type === 'Episode' && <Text style={styles.subtitle}>{subtitle}</Text>}
					<Text style={styles.meta}>{meta}</Text>
					{watched && <Text style={styles.watched}>✓ Watched</Text>}
					{item.Overview ? (
						<Text style={styles.overview} numberOfLines={7}>
							{item.Overview}
						</Text>
					) : null}
					<View style={styles.actions}>
						{playable && resumeAt > 0 && (
							<FocusButton
								label={`Resume from ${formatClock(resumeAt)}`}
								onPress={() => push({ name: 'player', itemId })}
								hasTVPreferredFocus
							/>
						)}
						{playable && (
							<FocusButton
								label={resumeAt > 0 ? 'Play from start' : 'Play'}
								variant={resumeAt > 0 ? 'secondary' : 'primary'}
								onPress={() => push({ name: 'player', itemId, startOver: true })}
								hasTVPreferredFocus={resumeAt === 0}
							/>
						)}
						{playable && (
							<FocusButton
								label={watched ? 'Mark unwatched' : 'Mark watched'}
								variant="secondary"
								onPress={toggleWatched}
								loading={saving}
							/>
						)}
						{item.Type === 'Episode' && item.SeriesId && (
							<FocusButton
								label="Go to series"
								variant="secondary"
								onPress={() =>
									push({ name: 'series', seriesId: item.SeriesId as string, title: item.SeriesName ?? '' })
								}
							/>
						)}
					</View>
				</View>
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	screen: { flex: 1, backgroundColor: colors.background },
	backdrop: { ...StyleSheet.absoluteFillObject, opacity: 0.4 },
	shade: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.background, opacity: 0.45 },
	body: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.edge },
	poster: { width: px(400), height: px(600), borderRadius: px(12), marginRight: space.xl },
	details: { flex: 1 },
	title: { color: colors.text, fontSize: font.hero, fontWeight: '700' },
	subtitle: { color: colors.text, fontSize: font.large, marginTop: space.xs },
	meta: { color: colors.textMuted, fontSize: font.body, marginTop: space.sm },
	watched: { color: colors.watched, fontSize: font.body, marginTop: space.sm },
	overview: { color: colors.textMuted, fontSize: font.body, lineHeight: px(36), marginTop: space.md, maxWidth: px(1100) },
	actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, marginTop: space.lg },
});
