export { transportSource } from './transport-stream.js';
import { shutdownTranscoder as shutdownJobs } from './job-manager.js';
import { stopReaper } from './reaper.js';

export {
  accelFor,
  activeJobs,
  encodeStatus,
  ensurePlaylist,
  ensurePreview,
  ensureSegment,
  holdRendition,
  markHardwareFailed,
  resetTranscodes,
  setTranscodeLogger,
  warmSegments,
} from './job-manager.js';
export { hwDecodeArgs, videoEncodeArgs } from './ffmpeg-args.js';
export { startReaper } from './reaper.js';
export type { TranscodeSource } from './transcode.types.js';

export async function shutdownTranscoder(): Promise<void> {
  stopReaper();
  await shutdownJobs();
}
