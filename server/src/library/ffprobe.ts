/*
 * ffprobe.ts — reads technical details out of a video file.
 *
 * Runs the ffprobe tool (installed alongside ffmpeg in the image) on one
 * file and boils its JSON report down to what PinchTube needs: duration,
 * picture size, frame rate, codecs, bitrate and any chapters embedded in the
 * file. scanner.ts calls it for every new or changed video; the result is
 * stored in the videos table.
 */

import { execFile } from 'node:child_process';
import { config } from '../config.js';

let log: { warn: (message: string) => void } = { warn: () => {} };

/** Supplies the application logger without coupling this helper to Fastify. */
export function setFfprobeLogger(logger: typeof log): void {
  log = logger;
}

/** What the scanner keeps from ffprobe's report. */
export interface MediaInfo {
  duration: number | null;
  width: number | null;
  height: number | null;
  fps: number | null;
  vcodec: string | null;
  acodec: string | null;
  container: string | null;
  bitrate: number | null;
  /** Raw `chapters` array from ffprobe; parsed by library/chapters.ts. */
  chapters: unknown[];
}

interface ProbeStream {
  codec_type?: string;
  disposition?: { attached_pic?: number };
  duration?: string;
  width?: number;
  height?: number;
  avg_frame_rate?: string;
  r_frame_rate?: string;
  codec_name?: string;
}
interface ProbeData { streams?: ProbeStream[]; format?: { duration?: string; format_name?: string; bit_rate?: string }; chapters?: unknown[]; }

export interface TechnicalProbe {
  videoProfile: string | null; videoLevel: number | null; pixelFormat: string | null; colorDepth: number | null;
  colorSpace: string | null; hdr: string | null; fieldOrder: string | null;
  audioTracks: { codec: string | null; profile: string | null; channels: number | null; sampleRate: number | null }[];
}

interface TechnicalStream extends ProbeStream {
  profile?: string; level?: number; pix_fmt?: string; bits_per_raw_sample?: string; bits_per_sample?: number;
  color_space?: string; color_transfer?: string; color_primaries?: string; field_order?: string; channels?: number; sample_rate?: string;
}

/** Reads only allowlisted stream properties used by the user-initiated report. */
export async function probeTechnical(file: string): Promise<TechnicalProbe | null> {
  let stdout: string;
  try { stdout = await run(['-v', 'quiet', '-print_format', 'json', '-show_streams', file], 15_000); } catch { return null; }
  let streams: TechnicalStream[];
  try { streams = (JSON.parse(stdout) as { streams?: TechnicalStream[] }).streams ?? []; } catch { return null; }
  const video = streams.find((stream) => stream.codec_type === 'video' && stream.disposition?.attached_pic !== 1);
  const audioTracks = streams.filter((stream) => stream.codec_type === 'audio').map((stream) => ({
    codec: stream.codec_name ?? null,
    profile: stream.profile ?? null,
    channels: Number.isFinite(stream.channels) ? stream.channels ?? null : null,
    sampleRate: Number(stream.sample_rate) || null,
  }));
  const transfer = video?.color_transfer ?? null;
  return {
    videoProfile: video?.profile ?? null, videoLevel: Number.isFinite(video?.level) ? video?.level ?? null : null,
    pixelFormat: video?.pix_fmt ?? null, colorDepth: Number(video?.bits_per_raw_sample) || video?.bits_per_sample || null,
    colorSpace: video?.color_space ?? null,
    hdr: transfer && /smpte2084|arib-std-b67/i.test(transfer) ? transfer : null,
    fieldOrder: video?.field_order ?? null,
    audioTracks,
  };
}

/** Runs ffprobe and resolves with its output, giving up after 30 seconds. */
function run(args: string[], timeoutMs = 30_000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      config.ffprobe,
      args,
      { timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout) => (err ? reject(err) : resolve(stdout)),
    );
  });
}

/** ffprobe gives frame rates as fractions such as "30000/1001"; this turns them into a number. */
function parseFps(raw: unknown): number | null {
  if (typeof raw !== 'string' || !raw.includes('/')) return null;
  const [num, den] = raw.split('/').map(Number);
  if (!Number.isFinite(num) || !Number.isFinite(den) || den === 0) return null;
  const fps = num / den;
  return Number.isFinite(fps) && fps > 0 && fps < 1000 ? fps : null;
}

/** Probes one file; null when ffprobe fails or the file is not a readable video. */
export async function probe(file: string): Promise<MediaInfo | null> {
  let stdout: string;
  try {
    stdout = await run([
      '-v', 'quiet',
      '-print_format', 'json',
      '-show_format',
      '-show_streams',
      '-show_chapters',
      file,
    ]);
  } catch (error: unknown) {
    log.warn(`ffprobe: could not inspect ${file}: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }

  let data: ProbeData;
  try {
    data = JSON.parse(stdout) as ProbeData;
  } catch {
    return null;
  }

  // The first real video stream (not embedded cover art) and the first audio stream.
  const streams = Array.isArray(data.streams) ? data.streams : [];
  const video = streams.find((s) => s.codec_type === 'video' && s.disposition?.attached_pic !== 1);
  const audio = streams.find((s) => s.codec_type === 'audio');

  const duration =
    Number(data?.format?.duration) ||
    Number(video?.duration) ||
    null;

  return {
    duration: Number.isFinite(duration) && (duration as number) > 0 ? Number(duration) : null,
    width: Number(video?.width) || null,
    height: Number(video?.height) || null,
    fps: parseFps(video?.avg_frame_rate) ?? parseFps(video?.r_frame_rate),
    vcodec: video?.codec_name ?? null,
    acodec: audio?.codec_name ?? null,
    container: data?.format?.format_name ?? null,
    bitrate: Number(data?.format?.bit_rate) || null,
    chapters: Array.isArray(data?.chapters) ? data.chapters : [],
  };
}
