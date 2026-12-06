import type { ScanState } from './scan.types.js';

export const scanState: ScanState = {
  running: false,
  full: false,
  startedAt: null,
  finishedAt: null,
  phase: 'idle',
  currentPath: null,
  channelsSeen: 0,
  videosAdded: 0,
  videosUpdated: 0,
  videosRemoved: 0,
  error: null,
};

export function startScanState(full: boolean, startedAt: number): void {
  Object.assign(scanState, {
    running: true,
    full,
    startedAt,
    finishedAt: null,
    phase: 'starting',
    currentPath: null,
    channelsSeen: 0,
    videosAdded: 0,
    videosUpdated: 0,
    videosRemoved: 0,
    error: null,
  });
}

export function finishScanState(error: unknown): void {
  if (error) {
    const message = typeof error === 'object' && error !== null && 'message' in error ? error.message : undefined;
    scanState.error = message ? String(message) : String(error);
    scanState.phase = 'failed';
  }
  scanState.running = false;
  scanState.finishedAt = Date.now();
  scanState.currentPath = null;
}
