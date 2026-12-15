import type { JellyfinApi } from './api';
import { ticksToSeconds } from './time';
import type { BaseItem } from './types';

/** "S1:E3" for an episode, or '' when the numbers are unknown. */
export function episodeCode(item: BaseItem): string {
	if (item.Type !== 'Episode') {
		return '';
	}
	const season = item.ParentIndexNumber;
	const episode = item.IndexNumber;
	if (season === undefined && episode === undefined) {
		return '';
	}
	if (season === undefined) {
		return `E${episode}`;
	}
	return episode === undefined ? `S${season}` : `S${season}:E${episode}`;
}

/** The main and secondary lines for a card. */
export function cardTitles(item: BaseItem): { title: string; subtitle: string } {
	if (item.Type === 'Episode') {
		const code = episodeCode(item);
		return {
			title: item.SeriesName ?? item.Name,
			subtitle: code ? `${code} · ${item.Name}` : item.Name,
		};
	}
	return { title: item.Name, subtitle: item.ProductionYear ? String(item.ProductionYear) : '' };
}

/** How far through an item is, from 0 to 1, or null if not started. */
export function progressFraction(item: BaseItem): number | null {
	const position = ticksToSeconds(item.UserData?.PlaybackPositionTicks);
	const duration = ticksToSeconds(item.RunTimeTicks);
	if (position <= 0 || duration <= 0) {
		return null;
	}
	return Math.min(1, position / duration);
}

export function isWatched(item: BaseItem): boolean {
	return Boolean(item.UserData?.Played);
}

/** For a series or season, how many episodes are left to watch. */
export function unwatchedCount(item: BaseItem): number {
	return item.UserData?.UnplayedItemCount ?? 0;
}

/** A wide image (16:9) for rows like Continue Watching. Episodes fall back to their series' art. */
export function landscapeImage(api: JellyfinApi, item: BaseItem, maxWidth = 480): string | null {
	if (item.ImageTags?.Thumb) {
		return api.imageUrl(item.Id, 'Thumb', { tag: item.ImageTags.Thumb, maxWidth });
	}
	if (item.Type === 'Episode' && item.ImageTags?.Primary) {
		return api.imageUrl(item.Id, 'Primary', { tag: item.ImageTags.Primary, maxWidth });
	}
	if (item.ParentThumbItemId && item.ParentThumbImageTag) {
		return api.imageUrl(item.ParentThumbItemId, 'Thumb', { tag: item.ParentThumbImageTag, maxWidth });
	}
	if (item.BackdropImageTags?.length) {
		return api.imageUrl(item.Id, 'Backdrop', { tag: item.BackdropImageTags[0], maxWidth });
	}
	if (item.ParentBackdropItemId && item.ParentBackdropImageTags?.length) {
		return api.imageUrl(item.ParentBackdropItemId, 'Backdrop', { tag: item.ParentBackdropImageTags[0], maxWidth });
	}
	if (item.ImageTags?.Primary) {
		return api.imageUrl(item.Id, 'Primary', { tag: item.ImageTags.Primary, maxWidth });
	}
	return null;
}

/** A tall poster image (2:3). Episodes and seasons fall back to their series poster. */
export function posterImage(api: JellyfinApi, item: BaseItem, maxHeight = 360): string | null {
	if (item.ImageTags?.Primary && item.Type !== 'Episode') {
		return api.imageUrl(item.Id, 'Primary', { tag: item.ImageTags.Primary, maxHeight });
	}
	if (item.SeriesId && item.SeriesPrimaryImageTag) {
		return api.imageUrl(item.SeriesId, 'Primary', { tag: item.SeriesPrimaryImageTag, maxHeight });
	}
	if (item.ImageTags?.Primary) {
		return api.imageUrl(item.Id, 'Primary', { tag: item.ImageTags.Primary, maxHeight });
	}
	return null;
}

export function backdropImage(api: JellyfinApi, item: BaseItem, maxWidth = 1920): string | null {
	if (item.BackdropImageTags?.length) {
		return api.imageUrl(item.Id, 'Backdrop', { tag: item.BackdropImageTags[0], maxWidth });
	}
	if (item.ParentBackdropItemId && item.ParentBackdropImageTags?.length) {
		return api.imageUrl(item.ParentBackdropItemId, 'Backdrop', { tag: item.ParentBackdropImageTags[0], maxWidth });
	}
	return null;
}

/** Finds the episode after this one in the series, across seasons. */
export async function findNextEpisode(api: JellyfinApi, episode: BaseItem): Promise<BaseItem | null> {
	if (episode.Type !== 'Episode' || !episode.SeriesId) {
		return null;
	}
	const result = await api.getEpisodes(episode.SeriesId, { startItemId: episode.Id, limit: 2 });
	const items = result.Items ?? [];
	const index = items.findIndex((item) => item.Id === episode.Id);
	if (index === -1) {
		return null;
	}
	return items[index + 1] ?? null;
}
