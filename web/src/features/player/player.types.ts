import type { VideoDto, WatchPayload } from '../../shared/api/types';

export type PlayerMenuTab = null | 'root' | 'quality' | 'speed' | 'captions';

export interface PlayerProps {
  video: VideoDto;
  playback: WatchPayload['playback'];
  startAt: number;
  onProgress: (position: number, duration: number) => void;
  onEnded: () => void;
  theater?: boolean;
  onToggleTheater?: () => void;
  forcedQuality?: string;
  dataSaver?: boolean;
  onPrevious?: () => void;
  onNext?: () => void;
  trackButtons?: boolean;
  onTime?: (seconds: number) => void;
  offline?: { url: string; label: string } | null;
}

export interface PlayerHandle {
  seekTo: (seconds: number) => void;
  getPosition: () => { position: number; duration: number };
}
