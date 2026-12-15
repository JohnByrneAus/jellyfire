import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { BaseItem } from '../../core/types';
import { CARD_SIZES, ItemCard } from '../components/ItemCard';
import { describeError, ErrorView, Loading } from '../components/StatusView';
import { useApp } from '../navigation';
import { colors, font, space } from '../theme';

const PAGE_SIZE = 60;

/** What to list for each kind of library. */
function queryFor(view: BaseItem): { includeItemTypes?: string[]; recursive?: boolean } {
	switch (view.CollectionType) {
		case 'movies':
			return { includeItemTypes: ['Movie'], recursive: true };
		case 'tvshows':
			return { includeItemTypes: ['Series'], recursive: true };
		case 'music':
			return { includeItemTypes: ['MusicAlbum'], recursive: true };
		case 'boxsets':
			return { includeItemTypes: ['BoxSet'], recursive: true };
		default:
			return { recursive: false };
	}
}

export function LibraryScreen({ view }: { view: BaseItem }) {
	const { api, push } = useApp();
	const { width } = useWindowDimensions();
	const [items, setItems] = useState<BaseItem[]>([]);
	const [total, setTotal] = useState<number | null>(null);
	const [error, setError] = useState<unknown>(null);
	const loadingMore = useRef(false);
	const shape = view.CollectionType === 'music' ? 'square' : 'poster';
	const size = CARD_SIZES[shape];
	const columns = Math.max(1, Math.floor((width - space.edge * 2) / (size.width + space.md)));

	const loadMore = useCallback(async () => {
		if (loadingMore.current || (total !== null && items.length >= total)) {
			return;
		}
		loadingMore.current = true;
		try {
			const result = await api.getItems({
				parentId: view.Id,
				...queryFor(view),
				startIndex: items.length,
				limit: PAGE_SIZE,
			});
			setItems((current) => [...current, ...result.Items]);
			setTotal(result.TotalRecordCount);
			setError(null);
		} catch (cause) {
			setError(cause);
		} finally {
			loadingMore.current = false;
		}
	}, [api, view, items.length, total]);

	useEffect(() => {
		loadMore();
		// Load the first page once; later pages load as the list scrolls.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	const open = useCallback(
		(item: BaseItem) => {
			if (item.Type === 'Series') {
				push({ name: 'series', seriesId: item.Id, title: item.Name });
			} else if (item.IsFolder && item.Type !== 'MusicAlbum') {
				push({ name: 'library', view: item });
			} else {
				push({ name: 'item', itemId: item.Id });
			}
		},
		[push],
	);

	if (error && items.length === 0) {
		return <ErrorView message={describeError(error)} onRetry={loadMore} />;
	}
	if (total === null) {
		return <Loading />;
	}

	return (
		<View style={styles.screen}>
			<Text style={styles.title} accessibilityRole="header">
				{view.Name}
				<Text style={styles.count}>{`  ${total} items`}</Text>
			</Text>
			<FlatList
				key={columns}
				data={items}
				numColumns={columns}
				keyExtractor={(item) => item.Id}
				renderItem={({ item, index }) => (
					<View style={styles.cell}>
						<ItemCard item={item} shape={shape} onPress={open} hasTVPreferredFocus={index === 0} />
					</View>
				)}
				onEndReached={loadMore}
				onEndReachedThreshold={1.5}
				contentContainerStyle={styles.grid}
				ListEmptyComponent={<Text style={styles.empty}>This library is empty.</Text>}
			/>
		</View>
	);
}

const styles = StyleSheet.create({
	screen: { flex: 1, backgroundColor: colors.background, paddingTop: space.lg },
	title: { color: colors.text, fontSize: font.title, fontWeight: '700', marginHorizontal: space.edge, marginBottom: space.md },
	count: { color: colors.textFaint, fontSize: font.body, fontWeight: '400' },
	grid: { paddingHorizontal: space.edge, paddingBottom: space.xl },
	cell: { marginBottom: space.lg },
	empty: { color: colors.textMuted, fontSize: font.body },
});
