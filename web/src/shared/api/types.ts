/*
 * shared/api/types.ts — API contracts and URL builders for the web app.
 *
 * It provides two things:
 *   - TypeScript types describing what each API call returns; these mirror
 *     the server's domain DTOs (for example, VideoDto in modules/video)
 *   - `urls`: builders for addresses that are used directly by <img> and
 *     <video> elements rather than fetched as JSON (artwork, streams, subtitles)
 */

// ------------------------------------------------------------------ users --

/** The signed-in user. */
export interface CurrentUser {
  id: number;
  username: string;
  isAdmin: boolean;
  twoFactor: boolean;
}

/** An account as the admin's Users panel sees it. */
export interface ManagedUser {
  id: number;
  username: string;
  isAdmin: boolean;
  allChannels: boolean;
  channels: string[];
  twoFactor: boolean;
  createdAt: number;
  /** When the account last used the app; null if it never has. */
  lastActive: number | null;
}

/** A playlist, as listed. */
export interface PlaylistDto {
  id: number;
  name: string;
  shared: boolean;
  /** Off: viewers can play everything in it, even from channels they cannot otherwise see. */
  strict: boolean;
  /** The signed-in user's own quality for this playlist. */
  quality: string;
  owner: string;
  mine: boolean;
  count: number;
  duration: number;
  coverVideoId: string | null;
  updatedAt: number;
}

// ------------------------------------------------------------------ types --

/** A video, with this user's progress through it. */
export interface VideoDto {
  id: string;
  title: string;
  plot: string | null;
  aired: number | null;
  addedAt: number;
  duration: number | null;
  width: number | null;
  height: number | null;
  vcodec: string | null;
  acodec: string | null;
  container: string | null;
  size: number | null;
  season: string | null;
  path: string;
  relPath: string;
  channelId: string;
  channelTitle: string;
  hasThumb: boolean;
  subtitles: { index: number; lang: string; label: string }[];
  youtubeId: string | null;
  sourceUrl: string | null;
  chapters: Chapter[];
  progress: { position: number; watched: boolean };
  shortMode: 'auto' | 'short' | 'regular';
  isShort: boolean;
}

/** Strictly allowlisted anonymous data returned only when a report is opened. */
export interface VideoDiagnosticsDto {
  applicationVersion: string | null;
  buildRevision: string | null;
  ffmpegVersion: string | null;
  ffprobeVersion: string | null;
  media: { container: string | null; videoCodec: string | null; videoProfile: string | null; videoLevel: number | null; audioCodec: string | null; audioProfile: string | null; width: number | null; height: number | null; fps: number | null; bitrate: number | null; duration: number | null; colorDepth: number | null; pixelFormat: string | null; colorSpace: string | null; hdr: string | null; fieldOrder: string | null; audioTrackCount: number | null; audioTracks: { codec: string | null; profile: string | null; channels: number | null; sampleRate: number | null }[] };
}

export interface ActorDto {
  description?: string | null;
  bannerVersion?: number;
  id: string;
  name: string;
  imageVersion: number;
  videoCount?: number;
}
export interface ProducerDto { id: string; name: string; imageVersion: number; videoCount?: number; }
export interface TagDto { id: string; name: string; videoCount?: number; }

/** A chapter or SponsorBlock segment, in seconds. */
export interface Chapter {
  start: number;
  end: number;
  title: string;
  kind: 'chapter' | 'sponsor';
}

/** A channel, with counts for this user. */
export interface ChannelDto {
  id: string;
  title: string;
  plot: string | null;
  videoCount: number;
  latestAired: number | null;
  unwatchedCount: number;
  hasPoster: boolean;
  hasBanner: boolean;
  hasFanart: boolean;
  /** Changes when an uploaded image does; pass it to urls.channelArt. */
  artVersion: number;
}

/** Which parts of a channel an administrator has edited. */
export interface ChannelEdits {
  title: boolean;
  plot: boolean;
  poster: boolean;
  banner: boolean;
  fanart: boolean;
}

/** One row of the home page. */
export interface HomeRowDto {
  id: string;
  kind: 'videos';
  title: string;
  items: VideoDto[];
  channel?: ChannelDto;
  link?: string;
}

/** A converted quality the video can be played at. */
export interface RenditionDto {
  id: string;
  label: string;
  /** The shorter side of the picture, as in "1080p". */
  size: number;
  bitrate: number;
}

/** Everything the watch page gets for a video (GET /api/videos/:id). */
export interface WatchPayload {
  video: VideoDto;
  /** False when a playlist granted this video without access to its channel. */
  channelAccessible: boolean;
  playback: {
    renditions: RenditionDto[];
    original: {
      available: boolean;
      container?: string | null;
      vcodec?: string | null;
      acodec?: string | null;
      height?: number | null;
      width?: number | null;
      size?: number | null;
    };
    defaults: { wifi: string; cellular: string };
    audioOnly: { id: string; label: string; available: boolean };
    subtitlesDefault: boolean;
    subtitleFontScale: number;
    autoplayNext: boolean;
    autoplayOnOpen: boolean;
    queueQuality: string;
    centerPlayButton: boolean;
    fadeOutSeconds: number;
    sponsorSkipPrompt: boolean;
    sponsorAutoSkip: boolean;
    gestureVolume: boolean;
    gestureBrightness: boolean;
    seekStep: number;
    resumeThresholdSeconds: number;
  };
  upNext: VideoDto[];
  actors: ActorDto[];
  producers: ProducerDto[];
  tags: TagDto[];
}

export type HwAccelMode = 'auto' | 'vaapi' | 'qsv' | 'nvenc' | 'none';

/**
 * `library` and `transcode` are server-wide and only sent to administrators —
 * for anyone else they are simply absent, so only read them behind an
 * isAdmin check. Everything else is the signed-in user's own.
 */
/** Every setting, by section (see server/src/modules/settings). */
export interface AppSettings {
  library: {
    mediaPath: string;
    scanIntervalMinutes: number;
    watcherEnabled: boolean;
    watcherUsePolling: boolean;
  };
  appearance: {
    theme: 'system' | 'dark' | 'light';
    accent: string;
    sponsorColor: string;
    cardSize: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
    dimWatched: boolean;
    channelLayout: 'auto' | 'grid' | 'list';
    animateMenu: boolean;
    visibleSections: {
      channels: boolean;
      tags: boolean;
      actors: boolean;
      producers: boolean;
      shorts: boolean;
    };
  };
  home: {
    rows: { id: string; enabled: boolean; title: string; limit: number; videosPerChannel?: number }[];
    channelOrder: 'name' | 'recent';
    channelRows: { id: string; enabled: boolean; pinned: boolean }[];
  };
  playback: {
    defaultQualityWifi: string;
    defaultQualityCellular: string;
    maxQuality: string;
    queueQuality: string;
    queueAdvance: 'always' | 'threshold' | 'custom' | 'complete' | 'never';
    queueAdvancePercent: number;
    centerPlayButton: boolean;
    fadeOutSeconds: number;
    sponsorSkipPrompt: boolean;
    sponsorAutoSkip: boolean;
    gestureVolume: boolean;
    gestureBrightness: boolean;
    autoplayNext: boolean;
    autoplayOnOpen: boolean;
    watchedThreshold: number;
    resumeThresholdSeconds: number;
    seekStep: number;
    subtitlesDefault: boolean;
    subtitleFontScale: number;
  };
  transcode: {
    hwaccel: HwAccelMode;
    preset: string;
    segmentSeconds: number;
    cacheSizeGb: number;
    maxConcurrentJobs: number;
  };
  ui: {
    defaultSort: string;
    hideWatched: boolean;
    pageSize: number;
    downloadsByChannel: boolean;
    autoDeleteWatchedDownloads: boolean;
    autoDeleteSince: number;
  };
  shorts: { autoClassifyVertical: boolean; autoClassifyDuration: boolean; maxDurationSeconds: number };
}

/** A partial settings document accepted by PUT /api/settings. */
export type AppSettingsPatch = { [Section in keyof AppSettings]?: Partial<AppSettings[Section]> };

export interface MediaPathCheck {
  checking: boolean;
  ok?: boolean;
  channelCount?: number;
  sample?: string[];
  error?: string;
}

export type CodecKey = 'h264' | 'vp9' | 'av1' | 'hevc' | 'other';

export interface SizeSegment {
  codec: CodecKey;
  bytes: number;
  videos: number;
}

/** Disk use per channel and codec, for the size charts. */
export interface SizeBreakdown {
  totalBytes: number;
  totalVideos: number;
  channels: { id: string; title: string; bytes: number; videos: number; segments: SizeSegment[] }[];
  codecs: (SizeSegment & { label: string })[];
}

/** A channel's row on the home page, for the Home settings list. */
export interface HomeChannelDto {
  id: string;
  title: string;
  videoCount: number;
  enabled: boolean;
  pinned: boolean;
}

/** How a download copy is coming along on the server (server/src/media/downloads.ts). */
export interface DownloadStatus {
  state: 'waiting' | 'working' | 'ready' | 'failed';
  progress: number;
  size: number | null;
  error: string | null;
}

/** Progress of a library scan. */
/** What one video in a "Download all" would be saved at. */
export interface DownloadPlanItem {
  id: string;
  quality: string;
  label: string;
  bytes: number | null;
}

export interface ScanStatus {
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

/** The System section of Settings (GET /api/system). */
export interface SystemInfo {
  library: { videos: number; channels: number; watched: number; totalBytes: number };
  scan: ScanStatus;
  transcode: {
    status: string;
    ffmpegVersion: string | null;
    vaapiDevice: string | null;
    available: Record<'vaapi' | 'qsv' | 'nvenc', boolean>;
    tested: Record<'vaapi' | 'qsv' | 'nvenc', string>;
    details: Record<'vaapi' | 'qsv' | 'nvenc', string | null>;
    error: string | null;
    activeJobs: { video: string; rendition: string; startSegment: number; hardware: boolean }[];
  };
  cache: { bytes: number; limitBytes: number };
  paths: { media: string; data: string; cache: string };
  version: string;
}

// ------------------------------------------------------------------ urls ---

/** Addresses used directly by images, the video player and subtitle tracks. */
export const urls = {
  videoThumb: (id: string, width = 480) => `/api/images/video/${id}/thumb?w=${width}`,
  channelArt: (id: string, kind: 'poster' | 'banner' | 'fanart', width = 320, version = 0) =>
    `/api/images/channel/${id}/${kind}?w=${width}&v=${version}`,
  actorBanner: (id: string, version: number) => `/api/images/actors/${id}/banner?v=${version}`,
  actorImage: (id: string, version = 0) => `/api/images/actors/${id}?v=${version}`,
  producerImage: (id: string, version = 0) => `/api/images/producers/${id}?v=${version}`,
  original: (id: string) => `/api/stream/${id}/original`,
  preview: (id: string) => `/api/stream/${id}/preview.mp4`,
  hlsMaster: (id: string) => `/api/stream/${id}/master.m3u8`,
  hlsVariant: (id: string, rendition: string) => `/api/stream/${id}/${rendition}/index.m3u8`,
  hlsAudio: (id: string) => `/api/stream/${id}/audio/index.m3u8`,
  subtitle: (id: string, index: number) => `/api/stream/${id}/subtitles/${index}.vtt`,
};

export type IndexStatus = 'indexed' | 'excluded' | 'pending' | 'metadata' | 'access' | 'unsupported' | 'unindexed' | 'missing' | 'unknown';
export type IndexReason = IndexStatus | 'hiddenPath' | 'depth' | 'partial' | 'symlink' | 'hiddenWatched' | 'scan' | 'staticImage' | 'invalidMedia';

export interface IndexDiagnosticFile {
  name: string;
  relativePath: string;
  size: number | null;
  extension: string;
  status: IndexStatus;
  reason: IndexReason | null;
  detail: string | null;
  inLibrary: boolean;
  canRescan: boolean;
  canInspect: boolean;
}

export interface ChannelIndexDiagnostics {
  title: string;
  directory: string;
  detected: number;
  displayed: number;
  unaccounted: number;
  scannedAt: number | null;
  running: boolean;
  scanError: string | null;
  directories: { relativePath: string; detail: string }[];
  directoryErrorCount: number;
  extensions: string[];
  items: IndexDiagnosticFile[];
  total: number;
  pageSize: number;
  page: number;
}

export interface IndexProbeReport {
  error: string | null;
  media: Record<string, string | number | null> | null;
  streams: Record<string, string | number | null>[];
}
