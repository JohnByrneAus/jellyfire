/**
 * The subset of Jellyfin's API models this app uses. Field names match the
 * server's JSON (PascalCase). Everything optional is genuinely optional on the
 * server side, so code must cope with it being missing.
 */

export type ItemType =
	| 'Movie'
	| 'Series'
	| 'Season'
	| 'Episode'
	| 'BoxSet'
	| 'CollectionFolder'
	| 'Folder'
	| 'Video'
	| 'MusicAlbum'
	| 'Audio'
	| 'Playlist'
	| 'UserView'
	| string;

export interface UserItemData {
	PlaybackPositionTicks?: number;
	PlayedPercentage?: number;
	Played?: boolean;
	UnplayedItemCount?: number;
	IsFavorite?: boolean;
}

export interface TrickplayInfo {
	Width: number;
	Height: number;
	TileWidth: number;
	TileHeight: number;
	ThumbnailCount: number;
	/** Milliseconds between thumbnails. */
	Interval: number;
	Bandwidth?: number;
}

export interface MediaStream {
	Index: number;
	Type: 'Video' | 'Audio' | 'Subtitle' | 'EmbeddedImage' | string;
	Codec?: string;
	Language?: string;
	DisplayTitle?: string;
	IsDefault?: boolean;
	IsExternal?: boolean;
	IsForced?: boolean;
	/** True for subtitle formats the server can send as text (SRT, ASS, WebVTT, mov_text...). */
	IsTextSubtitleStream?: boolean;
	/** The track's title in the file, such as "English (SDH)". */
	Title?: string;
	Channels?: number;
}

export interface MediaSourceInfo {
	Id: string;
	Container?: string;
	Path?: string;
	SupportsDirectPlay?: boolean;
	SupportsDirectStream?: boolean;
	SupportsTranscoding?: boolean;
	TranscodingUrl?: string;
	TranscodingSubProtocol?: string;
	TranscodingContainer?: string;
	RunTimeTicks?: number;
	MediaStreams?: MediaStream[];
	DefaultAudioStreamIndex?: number;
	DefaultSubtitleStreamIndex?: number;
	ETag?: string;
}

export interface BaseItem {
	Id: string;
	Name: string;
	Type: ItemType;
	CollectionType?: string;
	ServerId?: string;
	Overview?: string;
	ProductionYear?: number;
	OfficialRating?: string;
	CommunityRating?: number;
	RunTimeTicks?: number;
	IndexNumber?: number;
	ParentIndexNumber?: number;
	SeriesId?: string;
	SeriesName?: string;
	SeasonId?: string;
	SeasonName?: string;
	ParentId?: string;
	IsFolder?: boolean;
	MediaType?: string;
	ImageTags?: Record<string, string>;
	BackdropImageTags?: string[];
	ParentBackdropItemId?: string;
	ParentBackdropImageTags?: string[];
	SeriesPrimaryImageTag?: string;
	ParentThumbItemId?: string;
	ParentThumbImageTag?: string;
	PrimaryImageAspectRatio?: number;
	UserData?: UserItemData;
	ChildCount?: number;
	MediaSources?: MediaSourceInfo[];
	/** Keyed by media source id, then by thumbnail width. */
	Trickplay?: Record<string, Record<string, TrickplayInfo>>;
}

export interface ItemsResult {
	Items: BaseItem[];
	TotalRecordCount: number;
	StartIndex?: number;
}

export interface PublicSystemInfo {
	ServerName?: string;
	Version?: string;
	Id?: string;
	LocalAddress?: string;
}

export interface UserDto {
	Id: string;
	Name: string;
	ServerId?: string;
	PrimaryImageTag?: string;
}

export interface AuthenticationResult {
	User: UserDto;
	AccessToken: string;
	ServerId: string;
}

export interface QuickConnectResult {
	Authenticated: boolean;
	Secret: string;
	Code: string;
}

export interface PlaybackInfoResponse {
	MediaSources: MediaSourceInfo[];
	PlaySessionId: string;
	ErrorCode?: string;
}

export type PlayMethod = 'DirectPlay' | 'DirectStream' | 'Transcode';
