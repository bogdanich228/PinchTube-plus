export type HomeRowId = 'continue' | 'recent' | 'random' | 'channels';

export type CardSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';
export type OptionalNavigationSection = 'channels' | 'tags' | 'actors' | 'producers' | 'shorts';

export interface HomeRow {
  id: HomeRowId;
  enabled: boolean;
  title: string;
  limit: number;
  videosPerChannel?: number;
}

export interface ChannelRow {
  id: string;
  enabled: boolean;
  pinned: boolean;
}

export type HwAccelMode = 'auto' | 'vaapi' | 'qsv' | 'nvenc' | 'none';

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
    cardSize: CardSize;
    dimWatched: boolean;
    channelLayout: 'auto' | 'grid' | 'list';
    animateMenu: boolean;
    /** Optional catalogue links. New links can be added here without changing saved settings. */
    visibleSections: Record<OptionalNavigationSection, boolean>;
  };
  home: {
    rows: HomeRow[];
    channelOrder: 'name' | 'recent';
    channelRows: ChannelRow[];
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
    defaultSort: 'date_desc' | 'date_asc' | 'title_asc' | 'title_desc' | 'added_desc';
    hideWatched: boolean;
    pageSize: number;
    downloadsByChannel: boolean;
    autoDeleteWatchedDownloads: boolean;
    autoDeleteSince: number;
  };
  shorts: { autoClassifyVertical: boolean; autoClassifyDuration: boolean; maxDurationSeconds: number };
}
