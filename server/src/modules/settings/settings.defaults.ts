import { config } from '../../config.js';
import type { AppSettings, CardSize, HwAccelMode } from './settings.types.js';

export const CARD_SIZES: CardSize[] = ['xs', 'sm', 'md', 'lg', 'xl'];
export const HWACCEL_MODES: HwAccelMode[] = ['auto', 'vaapi', 'qsv', 'nvenc', 'none'];
export const GLOBAL_SECTIONS = ['library', 'transcode', 'shorts'] as const;
export const PERSONAL_SECTIONS = ['appearance', 'home', 'playback', 'ui'] as const;

export const defaultSettings: AppSettings = {
  library: {
    mediaPath: config.defaultMediaDir,
    scanIntervalMinutes: 60,
    watcherEnabled: true,
    watcherUsePolling: false,
  },
  appearance: {
    theme: 'system',
    accent: 'red',
    sponsorColor: 'green',
    cardSize: 'md',
    dimWatched: true,
    channelLayout: 'auto',
    animateMenu: true,
    visibleSections: {
      channels: true,
      tags: true,
      actors: true,
      producers: true,
    },
  },
  home: {
    rows: [
      { id: 'continue', enabled: true, title: 'Continue watching', limit: 20 },
      { id: 'recent', enabled: true, title: 'Recently added', limit: 20 },
      { id: 'random', enabled: true, title: 'Rediscover', limit: 20 },
      { id: 'channels', enabled: true, title: 'Channels', limit: 20, videosPerChannel: 15 },
    ],
    channelOrder: 'recent',
    channelRows: [],
  },
  playback: {
    defaultQualityWifi: 'original',
    defaultQualityCellular: '720p',
    maxQuality: 'original',
    queueQuality: 'auto',
    queueAdvance: 'always',
    queueAdvancePercent: 80,
    centerPlayButton: false,
    fadeOutSeconds: 0,
    sponsorSkipPrompt: true,
    sponsorAutoSkip: false,
    gestureVolume: true,
    gestureBrightness: true,
    autoplayNext: false,
    autoplayOnOpen: true,
    watchedThreshold: 0.9,
    resumeThresholdSeconds: 15,
    seekStep: 10,
    subtitlesDefault: false,
    subtitleFontScale: 125,
  },
  transcode: {
    hwaccel: 'auto',
    preset: 'veryfast',
    segmentSeconds: 4,
    cacheSizeGb: 20,
    maxConcurrentJobs: 3,
  },
  ui: {
    defaultSort: 'date_desc',
    hideWatched: false,
    pageSize: 48,
    downloadsByChannel: false,
    autoDeleteWatchedDownloads: false,
    autoDeleteSince: 0,
  },
  shorts: { autoClassifyVertical: true, autoClassifyDuration: false, maxDurationSeconds: 60 },
};
