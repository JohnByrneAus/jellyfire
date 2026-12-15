import type { BaseItem, TrickplayInfo } from './types';

/** Where to find the preview picture for a position: which tile image, and where in it. */
export interface TrickplayFrame {
	width: number;
	tileIndex: number;
	/** Offset of the thumbnail inside the tile image, in pixels. */
	x: number;
	y: number;
	thumbWidth: number;
	thumbHeight: number;
	tileImageWidth: number;
	tileImageHeight: number;
}

/** Picks the trickplay resolution closest to the wanted width. */
export function pickTrickplay(
	item: BaseItem,
	mediaSourceId: string,
	wantedWidth = 320,
): { width: number; info: TrickplayInfo } | null {
	const byWidth = item.Trickplay?.[mediaSourceId] ?? Object.values(item.Trickplay ?? {})[0];
	if (!byWidth) {
		return null;
	}
	let best: { width: number; info: TrickplayInfo } | null = null;
	for (const [key, info] of Object.entries(byWidth)) {
		const width = Number(key);
		if (!best || Math.abs(width - wantedWidth) < Math.abs(best.width - wantedWidth)) {
			best = { width, info };
		}
	}
	return best;
}

/**
 * Jellyfin stores preview pictures as grids ("tiles") of thumbnails, one every
 * Interval ms. This works out which grid and which cell hold a given position.
 */
export function trickplayFrame(width: number, info: TrickplayInfo, positionSeconds: number): TrickplayFrame {
	const perTile = info.TileWidth * info.TileHeight;
	const index = Math.min(
		Math.max(0, info.ThumbnailCount - 1),
		Math.max(0, Math.floor((positionSeconds * 1000) / info.Interval)),
	);
	const tileIndex = Math.floor(index / perTile);
	const inTile = index % perTile;
	return {
		width,
		tileIndex,
		x: (inTile % info.TileWidth) * info.Width,
		y: Math.floor(inTile / info.TileWidth) * info.Height,
		thumbWidth: info.Width,
		thumbHeight: info.Height,
		tileImageWidth: info.TileWidth * info.Width,
		tileImageHeight: info.TileHeight * info.Height,
	};
}
