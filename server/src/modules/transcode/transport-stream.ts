import { stat } from 'node:fs/promises';
import { probeTechnical, type TechnicalProbe } from '../../library/ffprobe.js';
import type { VideoRow } from '../video/video.types.js';
import type { TranscodeSource } from './transcode.types.js';

// Share the same stream decision across playlist, segment and warm requests.
const probes = new Map<string, Promise<TechnicalProbe | null>>();

export async function transportSource(row: VideoRow, quality: string, segmentSeconds: number): Promise<TranscodeSource> {
  const file = await stat(row.path);
  const id = `${row.id}-ts-${file.size}-${file.mtimeMs}-${segmentSeconds}`;
  let copyVideo = false;
  let copyAudio = false;
  if (quality === 'original') {
    let pending = probes.get(id);
    if (!pending) {
      if (probes.size >= 128) probes.delete(probes.keys().next().value!);
      pending = probeTechnical(row.path);
      probes.set(id, pending);
    }
    const info = await pending;
    const audio = info?.audioTracks[0];
    copyVideo = row.vcodec === 'h264' && info?.pixelFormat === 'yuv420p'
      && /^(Constrained Baseline|Baseline|Main|High)$/.test(info.videoProfile ?? '')
      && (!info.fieldOrder || ['progressive', 'unknown'].includes(info.fieldOrder));
    copyAudio = audio?.codec === 'aac' && audio.profile === 'LC' && (audio.channels ?? 0) <= 2
      && [44100, 48000].includes(audio.sampleRate ?? 0);
  }
  // Packet copy can cut only at real keyframes. Never seek/restart it on the
  // synthetic fixed grid, even when a previous job left partial segments.
  return {
    id: `${id}-${Number(copyVideo)}${Number(copyAudio)}-${row.duration ? 'timed' : 'vod'}`,
    path: row.path, duration: row.duration ?? 0, width: row.width, height: row.height,
    transport: { complete: copyVideo || !row.duration, copyVideo, copyAudio },
  };
}
