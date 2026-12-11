/** Who is asking: controls progress joins and visibility. */
export interface Viewer { id: number; isAdmin: boolean; allChannels: boolean; }

export interface SubtitleTrack { index: number; lang: string; label: string; ext: string; file: string; }

/** A videos row, joined with a channel title and optionally viewer progress. */
export interface VideoRow {
  id: string; channel_id: string; path: string; rel_path: string; season: string | null; title: string;
  plot: string | null; aired: number | null; duration: number | null; width: number | null; height: number | null;
  fps: number | null; vcodec: string | null; acodec: string | null; container: string | null;
  bitrate: number | null; size: number | null; thumb: string | null; subtitles: string | null;
  youtube_id?: string | null; source_url?: string | null; chapters?: string | null; short_mode: 'auto' | 'short' | 'regular'; added_at: number;
  channel_title?: string; p_position?: number | null; p_watched?: number | null;
}

export interface VideoDto {
  id: string; title: string; plot: string | null; aired: number | null; addedAt: number; duration: number | null;
  width: number | null; height: number | null; vcodec: string | null; acodec: string | null;
  container: string | null; size: number | null; season: string | null; path: string; relPath: string;
  channelId: string; channelTitle: string; hasThumb: boolean;
  subtitles: { index: number; lang: string; label: string }[]; youtubeId: string | null; sourceUrl: string | null;
  chapters: { start: number; end: number; title: string; kind: 'chapter' | 'sponsor' }[];
  progress: { position: number; watched: boolean };
  shortMode: 'auto' | 'short' | 'regular'; isShort: boolean;
}

export interface ActorDto { id: string; name: string; imageVersion: number; videoCount?: number; }
export interface ProducerDto { id: string; name: string; imageVersion: number; videoCount?: number; }
export interface TagDto { id: string; name: string; videoCount?: number; }

export type SortKey = 'date_desc' | 'date_asc' | 'title_asc' | 'title_desc' | 'added_desc' | 'added_asc';
export interface QueryOptions {
  channelId?: string; actorId?: string; producerId?: string; tagId?: string; untagged?: boolean; withoutActors?: boolean; withoutProducers?: boolean; search?: string;
  sort?: SortKey; watched?: 'all' | 'watched' | 'unwatched'; history?: boolean; shorts?: boolean; limit?: number; offset?: number;
}
