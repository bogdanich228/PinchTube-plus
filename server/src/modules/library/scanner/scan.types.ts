export interface ScanState {
  running: boolean;
  full: boolean;
  startedAt: number | null;
  finishedAt: number | null;
  phase: string;
  currentPath: string | null;
  channelsSeen: number;
  videosAdded: number;
  videosUpdated: number;
  videosRemoved: number;
  error: string | null;
}

export interface GroupedVideoFiles {
  video: string;
  nfo?: string;
  thumb?: string;
  subtitles: { file: string; lang: string; ext: string }[];
}

export interface ExistingVideo {
  id: string;
  mtime: number;
  size: number;
  container: string | null;
  vcodec: string | null;
  chapters: string | null;
  short_mode: 'auto' | 'short' | 'regular';
}

export interface VideoRow {
  id: string;
  channel_id: string;
  path: string;
  dir: string;
  rel_path: string;
  season: string;
  title: string;
  plot: string | null;
  aired: number;
  duration: number | null;
  width: number | null;
  height: number | null;
  fps: number | null;
  vcodec: string | null;
  acodec: string | null;
  container: string | null;
  bitrate: number | null;
  size: number;
  mtime: number;
  thumb: string | null;
  subtitles: string | null;
  youtube_id: string | null;
  source_url: string | null;
  chapters: string | null;
  short_mode: 'auto' | 'short' | 'regular';
  added_at: number;
  last_seen: number;
}
