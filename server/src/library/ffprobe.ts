/*
 * ffprobe.ts — reads technical details out of a video file.
 *
 * Runs the ffprobe tool (installed alongside ffmpeg in the image) on one
 * file and boils its JSON report down to what PinchTube needs: duration,
 * picture size, frame rate, codecs, bitrate and any chapters embedded in the
 * file. scanner.ts calls it for every new or changed video; the result is
 * stored in the videos table.
 */

import { execFile, spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { config } from '../config.js';

export const PROBE_CONCURRENCY = 4;
let activeProbes = 0;
const probeWaiters: (() => void)[] = [];

async function withProbeSlot<T>(task: () => Promise<T>): Promise<T> {
  if (activeProbes < PROBE_CONCURRENCY) activeProbes += 1;
  else await new Promise<void>((resolve) => probeWaiters.push(resolve));
  try {
    return await task();
  } finally {
    const next = probeWaiters.shift();
    if (next) next();
    else activeProbes -= 1;
  }
}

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
  return withProbeSlot(() => new Promise((resolve, reject) => {
    execFile(
      config.ffprobe,
      args,
      { timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout) => (err ? reject(err) : resolve(stdout)),
    );
  }));
}

/** ffprobe gives frame rates as fractions such as "30000/1001"; this turns them into a number. */
function parseFps(raw: unknown): number | null {
  if (typeof raw !== 'string' || !raw.includes('/')) return null;
  const [num, den] = raw.split('/').map(Number);
  if (!Number.isFinite(num) || !Number.isFinite(den) || den === 0) return null;
  const fps = num / den;
  return Number.isFinite(fps) && fps > 0 && fps < 1000 ? fps : null;
}

// Keep input self-contained. Playlist and reference demuxers can open other files.
const MEDIA_FORMATS = 'mov,matroska,webm,avi,flv,live_flv,mpegts,mpegtsraw,mpeg,mpegvideo,asf,ogg,h264,hevc,vc1,ivf,rm,m4v,mjpeg,dv,nut,png_pipe,jpeg_pipe,bmp_pipe,webp_pipe,tiff_pipe';

export async function inspectMedia(
  file: string,
  verify: () => Promise<{ dev: number; ino: number }>,
): Promise<{ data: ProbeData | null; error: string | null; accessError?: true }> {
  return withProbeSlot(async () => {
    let handle;
    try {
      const expected = await verify();
      handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      const actual = await handle.stat();
      if (!actual.isFile() || actual.dev !== expected.dev || actual.ino !== expected.ino) {
        throw new Error('Media file changed while opening');
      }
    } catch (error) {
      await handle?.close();
      return { data: null, error: error instanceof Error ? error.message : String(error), accessError: true };
    }

    try {
      const stdout = await new Promise<string>((resolve, reject) => {
        // Pass the verified descriptor so ffprobe never reopens the requested path.
        const child = spawn(config.ffprobe, [
          '-v', 'error', '-print_format', 'json', '-protocol_whitelist', 'file',
          '-format_whitelist', MEDIA_FORMATS, '-show_format', '-show_streams', '-show_chapters', '/dev/fd/3',
        ], { stdio: ['ignore', 'pipe', 'pipe', handle.fd] });
        const output: Buffer[] = [];
        let bytes = 0;
        let stderr = '';
        let failure: Error | undefined;
        const timer = setTimeout(() => {
          failure = new Error('FFprobe timed out after 30 seconds');
          child.kill('SIGKILL');
        }, 30_000);
        child.stdout.on('data', (chunk: Buffer) => {
          bytes += chunk.length;
          if (bytes > 8 * 1024 * 1024 && !failure) {
            failure = new Error('FFprobe output exceeded 8 MiB');
            child.kill('SIGKILL');
          } else if (!failure) output.push(chunk);
        });
        child.stderr.on('data', (chunk: Buffer) => { stderr = (stderr + chunk.toString()).slice(-4000); });
        child.once('error', (error) => { failure = error; });
        child.once('close', (code) => {
          clearTimeout(timer);
          if (failure) reject(failure);
          else if (code === 0) resolve(Buffer.concat(output).toString());
          else reject(new Error(stderr.trim() || `FFprobe exited with status ${code}`));
        });
      });
      const data = JSON.parse(stdout) as ProbeData;
      return { data, error: null };
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      log.warn(`ffprobe: could not inspect ${file}: ${detail}`);
      return { data: null, error: detail };
    } finally {
      await handle.close();
    }
  });
}

// Image demuxers also expose a "video" stream. A PNG/MJPEG codec inside
// an actual movie, or a movie without a duration, is not evidence of a still.
export function isStillFormat(format: string | null | undefined): boolean {
  return Boolean(format?.split(',').some(name => /^(?:image2(?:pipe)?|.+_pipe)$/i.test(name)));
}

export function mediaExclusion(result: { data: ProbeData | null; error: string | null; accessError?: true }) {
  if (result.accessError) return null;
  if (result.data) {
    if (isStillFormat(result.data.format?.format_name)) return 'staticImage';
    return mediaInfo(result.data) ? null : 'invalidMedia';
  }
  // Keep the demuxer whitelist in place, including for image sequences.
  const error = result.error ?? '';
  const rejected = /Format (\w+) not on whitelist/i.exec(error);
  if (isStillFormat(rejected?.[1])) return 'staticImage';
  if (rejected || /Invalid data found when processing input|: End of file$/i.test(error)) return 'invalidMedia';
  return null; // A timeout, missing probe or I/O failure is inconclusive.
}

export function mediaInfo(data: ProbeData): MediaInfo | null {
  // The first real video stream (not embedded cover art) and the first audio stream.
  const streams = Array.isArray(data.streams) ? data.streams : [];
  const video = streams.find((s) => s.codec_type === 'video' && s.disposition?.attached_pic !== 1 && s.codec_name !== 'unknown');
  if (!video || isStillFormat(data.format?.format_name)) return null;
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
