import React from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import type { BaseItem } from '../../core/types';
import { colors, font, px, space } from '../theme';
import { CARD_SIZES, type CardShape, ItemCard } from './ItemCard';

interface Props {
	title: string;
	items: BaseItem[];
	shape: CardShape;
	onPress: (item: BaseItem) => void;
	preferredFocus?: boolean;
}

export function ItemRow({ title, items, shape, onPress, preferredFocus }: Props) {
	if (items.length === 0) {
		return null;
	}
	const size = CARD_SIZES[shape];
	return (
		<View style={styles.row}>
			<Text style={styles.title} accessibilityRole="header">
				{title}
			</Text>
			<FlatList
				horizontal
				data={items}
				keyExtractor={(item) => item.Id}
				renderItem={({ item, index }) => (
					<ItemCard item={item} shape={shape} onPress={onPress} hasTVPreferredFocus={preferredFocus && index === 0} />
				)}
				showsHorizontalScrollIndicator={false}
				contentContainerStyle={styles.list}
				style={{ height: size.height + px(110) }}
				initialNumToRender={6}
				windowSize={5}
				getItemLayout={(_, index) => ({ length: size.width + space.md, offset: (size.width + space.md) * index, index })}
			/>
		</View>
	);
}

const styles = StyleSheet.create({
	row: { marginBottom: space.md },
	title: { color: colors.text, fontSize: font.large, fontWeight: '600', marginLeft: space.edge, marginBottom: space.sm },
	list: { paddingHorizontal: space.edge, paddingVertical: space.sm },
});
