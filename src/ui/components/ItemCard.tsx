import React, { memo } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '@amazon-devices/react-native-kepler';
import { cardTitles, isWatched, landscapeImage, posterImage, progressFraction, unwatchedCount } from '../../core/display';
import type { BaseItem } from '../../core/types';
import { useApp } from '../navigation';
import { colors, font, px, space } from '../theme';

export type CardShape = 'poster' | 'landscape' | 'square';

export const CARD_SIZES: Record<CardShape, { width: number; height: number }> = {
	poster: { width: px(220), height: px(330) },
	landscape: { width: px(400), height: px(225) },
	square: { width: px(260), height: px(260) },
};

interface Props {
	item: BaseItem;
	shape: CardShape;
	onPress: (item: BaseItem) => void;
	onFocus?: (item: BaseItem) => void;
	hasTVPreferredFocus?: boolean;
}

function ItemCardInner({ item, shape, onPress, onFocus, hasTVPreferredFocus }: Props) {
	const { api } = useApp();
	const size = CARD_SIZES[shape];
	const image = shape === 'landscape' ? landscapeImage(api, item, size.width * 2) : posterImage(api, item, size.height * 2);
	const { title, subtitle } = cardTitles(item);
	const progress = progressFraction(item);
	const watched = isWatched(item);
	const unwatched = item.Type === 'Series' || item.Type === 'Season' ? unwatchedCount(item) : 0;

	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
			onPress={() => onPress(item)}
			onFocus={() => onFocus?.(item)}
			hasTVPreferredFocus={hasTVPreferredFocus}
			style={styles.card}
		>
			{({ focused }) => (
				<View style={{ width: size.width }}>
					<View style={[styles.imageFrame, size, focused && styles.focusedFrame]}>
						{image ? (
							<Image source={{ uri: image }} style={styles.image} resizeMode="cover" />
						) : (
							<View style={styles.placeholder}>
								<Text style={styles.placeholderText} numberOfLines={3}>
									{title}
								</Text>
							</View>
						)}
						{watched && (
							<View style={styles.badge}>
								<Text style={styles.badgeText}>✓</Text>
							</View>
						)}
						{unwatched > 0 && (
							<View style={[styles.badge, styles.countBadge]}>
								<Text style={styles.badgeText}>{unwatched}</Text>
							</View>
						)}
						{progress !== null && !watched && (
							<View style={styles.progressTrack}>
								<View style={[styles.progressFill, { width: `${Math.round(progress * 100)}%` }]} />
							</View>
						)}
					</View>
					<Text style={[styles.title, focused && styles.focusedText]} numberOfLines={1}>
						{title}
					</Text>
					{subtitle ? (
						<Text style={styles.subtitle} numberOfLines={1}>
							{subtitle}
						</Text>
					) : null}
				</View>
			)}
		</Pressable>
	);
}

export const ItemCard = memo(ItemCardInner);

const styles = StyleSheet.create({
	card: { marginRight: space.md },
	imageFrame: {
		borderRadius: px(8),
		overflow: 'hidden',
		backgroundColor: colors.surface,
		borderWidth: px(4),
		borderColor: 'transparent',
	},
	focusedFrame: { borderColor: colors.focusRing, transform: [{ scale: 1.06 }] },
	image: { width: '100%', height: '100%' },
	placeholder: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: space.md },
	placeholderText: { color: colors.textMuted, fontSize: font.body, textAlign: 'center' },
	badge: {
		position: 'absolute',
		top: space.sm,
		right: space.sm,
		minWidth: px(36),
		height: px(36),
		borderRadius: px(18),
		backgroundColor: colors.watched,
		justifyContent: 'center',
		alignItems: 'center',
		paddingHorizontal: space.xs,
	},
	countBadge: { backgroundColor: colors.accent },
	badgeText: { color: colors.text, fontSize: font.small, fontWeight: '700' },
	progressTrack: { position: 'absolute', left: 0, right: 0, bottom: 0, height: px(8), backgroundColor: 'rgba(0,0,0,0.6)' },
	progressFill: { height: '100%', backgroundColor: colors.progress },
	title: { color: colors.textMuted, fontSize: font.body, marginTop: space.sm },
	focusedText: { color: colors.text, fontWeight: '600' },
	subtitle: { color: colors.textFaint, fontSize: font.small, marginTop: px(2) },
});
