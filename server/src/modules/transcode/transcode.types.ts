import type { ChildProcess } from 'node:child_process';
import type { Rendition } from '../../media/renditions.js';

export interface TranscodeSource {
  id: string;
  path: string;
  duration: number;
  transport?: { complete: boolean; copyVideo: boolean; copyAudio: boolean };
  width: number | null;
  height: number | null;
}

export interface TranscodeJobPlan {
  key: string;
  videoId: string;
  renditionId: string;
  dir: string;
  startSegment: number;
  usedHw: boolean;
  encoder: string;
  source: TranscodeSource;
  rendition: Rendition;
  segmentSeconds: number;
  preview?: { file: string; temporary: string; seconds: number };
}

export interface TranscodeJob extends TranscodeJobPlan {
  proc: ChildProcess;
  lastAccess: number;
  exited: boolean;
  exitCode: number | null;
  killed: boolean;
  stderr: string;
  startedAt: number;
}

export interface TranscodeLogger {
  info: (message: string) => void;
  warn: (message: string) => void;
  debug: (message: string) => void;
}
