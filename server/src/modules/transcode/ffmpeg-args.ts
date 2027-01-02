import path from 'node:path';
import { getSettings } from '../settings/settings.service.js';
import { type Accel } from '../../media/hwaccel.js';
import { isAudioOnly, outputSize } from '../../media/renditions.js';
import type { Rendition } from '../../media/renditions.js';
import type { TranscodeJobPlan, TranscodeSource } from './transcode.types.js';

function previewClips(duration: number): { start: number; seconds: number }[] {
  if (!Number.isFinite(duration) || duration <= 0) return [{ start: 0, seconds: 8 }];
  if (duration <= 8) return [{ start: 0, seconds: duration }];

  // Reserve room for the tail and combine contiguous reads on network shares.
  const starts = [0, Math.min(duration / 3, duration - 6), Math.min(2 * duration / 3, duration - 4), duration - 2];
  const clips: { start: number; seconds: number }[] = [];
  for (const start of starts) {
    const previous = clips[clips.length - 1];
    if (previous && previous.start + previous.seconds === start) previous.seconds += 2;
    else clips.push({ start, seconds: 2 });
  }
  return clips;
}

function previewArgs(source: TranscodeSource, height: number, output: string): string[] {
  const args = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-filter_complex_threads', '1'];
  const clips = previewClips(source.duration);
  const filters = clips.map(({ start, seconds }, index) => {
    if (start > 0) args.push('-ss', start.toFixed(6));
    args.push('-t', String(seconds), '-threads', '1', '-an', '-sn', '-dn', '-i', source.path);
    return `[${index}:V:0]setpts=PTS-STARTPTS,fps=15:eof_action=pass,trim=duration=${seconds}[v${index}]`;
  });
  const inputs = clips.map((_, index) => `[v${index}]`).join('');
  filters.push(`${inputs}concat=n=${clips.length}:v=1:a=0,scale=w='trunc(iw*min(1,${height}/ih)/2)*2':h='trunc(min(ih,${height})/2)*2'[out]`);
  return [
    ...args, '-filter_complex', filters.join(';'), '-map', '[out]', '-an', '-t', '8',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-pix_fmt', 'yuv420p', '-r', '15',
    '-movflags', '+faststart', '-f', 'mp4', output,
  ];
}

export function buildFfmpegArgs(job: TranscodeJobPlan, accel: Accel | null, seconds?: number): string[] {
  const { source, rendition, segmentSeconds, startSegment, dir } = job;
  if (job.preview) return previewArgs(source, rendition.size, job.preview.temporary);
  const muxer = [
    ...(seconds ? ['-t', String(seconds)] : []),
    ...hlsMuxerArgs(segmentSeconds, startSegment, dir, seconds ? 'warm.m3u8' : 'ffmpeg.m3u8'),
  ];
  const start = startSegment * segmentSeconds;
  const gop = Math.max(1, Math.round(segmentSeconds * 30));
  const args: string[] = ['-hide_banner', '-loglevel', 'error', '-nostdin'];

  if (source.transport) {
    // Let the TS demuxer unwrap PTS and correct discontinuities before muxing.
    args.push('-fflags', '+genpts', '-dts_delta_threshold', '1', '-analyzeduration', '20000000', '-probesize', '20000000');
    args.push('-f', 'mpegts');
  }
  if (isAudioOnly(rendition)) {
    if (start > 0) args.push('-ss', String(start));
    args.push('-i', source.path, '-map', '0:a:0', '-vn', '-sn', '-dn');
    if (source.transport) args.push('-af', 'aresample=async=1000');
    args.push('-c:a', 'aac', '-b:a', `${rendition.audioBitrate}k`, '-ac', '2', '-ar', '48000');
    if (start > 0) args.push('-output_ts_offset', String(start));
    args.push('-muxdelay', '0', '-muxpreload', '0', ...muxer);
    return args;
  }

  args.push(...hwDecodeArgs(accel));
  if (start > 0) args.push('-ss', String(start));
  args.push('-i', source.path, '-map', '0:v:0', '-map', '0:a:0?', '-sn', '-dn');
  const original = rendition.id === 'original' || rendition.id === 'original-safe';
  if (source.transport?.copyVideo) {
    args.push('-c:v', 'copy');
  } else {
    if (original) {
      args.push('-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2', '-c:v', 'libx264', '-preset', getSettings().transcode.preset || 'veryfast',
        '-crf', '16', '-pix_fmt', 'yuv420p', '-sc_threshold', '0');
    } else {
      args.push(...videoEncodeArgs(source, rendition, accel));
    }
    args.push('-force_key_frames', `expr:gte(t,n_forced*${segmentSeconds})`, '-g', String(gop), '-keyint_min', String(gop));
  }
  if (source.transport?.copyAudio) {
    args.push('-c:a', 'copy');
  } else {
    if (source.transport) args.push('-af', 'aresample=async=1000');
    args.push('-c:a', 'aac', '-b:a', `${rendition.audioBitrate}k`, '-ac', '2', '-ar', '48000');
  }
  if (start > 0) args.push('-output_ts_offset', String(start));
  args.push('-muxdelay', '0', '-muxpreload', '0', ...muxer);
  return args;
}

export function hwDecodeArgs(accel: Accel | null): string[] {
  const args: string[] = [];
  if (accel?.kind === 'vaapi' && accel.device) {
    args.push('-hwaccel', 'vaapi', '-hwaccel_device', accel.device, '-hwaccel_output_format', 'vaapi');
  } else if (accel?.kind === 'qsv' && accel.device) {
    args.push('-init_hw_device', `vaapi=va:${accel.device}`, '-init_hw_device', 'qsv=qs@va', '-filter_hw_device', 'qs');
    args.push('-hwaccel', 'vaapi', '-hwaccel_device', 'va', '-hwaccel_output_format', 'vaapi');
  } else if (accel?.kind === 'nvenc') {
    args.push('-hwaccel', 'cuda');
    if (accel.gpuScale) args.push('-hwaccel_output_format', 'cuda');
  }
  return args;
}

export function videoEncodeArgs(source: TranscodeSource, rendition: Rendition, accel: Accel | null): string[] {
  const args: string[] = [];
  const settings = getSettings();
  const frame = outputSize(source.width, source.height, rendition.size);
  const size = (width: string, height: string) => `${width}=${frame.width ?? -2}:${height}=${frame.height}`;
  const scaleTo = `${frame.width ?? -2}:${frame.height}`;
  const rate = ['-b:v', `${rendition.bitrate}k`, '-maxrate', `${rendition.maxrate}k`, '-bufsize', `${rendition.bufsize}k`];
  if (accel?.kind === 'vaapi') {
    args.push('-vf', `scale_vaapi=${size('w', 'h')}:format=nv12`, '-c:v', 'h264_vaapi', '-rc_mode', 'VBR', ...rate, '-profile:v', 'high');
  } else if (accel?.kind === 'qsv') {
    args.push('-vf', `scale_vaapi=${size('w', 'h')}:format=nv12,hwmap=derive_device=qsv,format=qsv`);
    args.push('-c:v', 'h264_qsv', '-preset', 'veryfast', ...rate, '-profile:v', 'high', '-forced_idr', '1');
  } else if (accel?.kind === 'nvenc') {
    args.push('-vf', accel.gpuScale ? `scale_cuda=${size('w', 'h')}:format=nv12` : `scale=${scaleTo}:flags=bicubic,format=yuv420p`);
    args.push('-c:v', 'h264_nvenc', '-preset', 'p4', '-rc', 'vbr', ...rate, '-profile:v', 'high', '-forced-idr', '1');
  } else {
    args.push('-vf', `scale=${scaleTo}:flags=bicubic`, '-c:v', 'libx264');
    args.push('-preset', settings.transcode.preset || 'veryfast', '-profile:v', 'high', '-pix_fmt', 'yuv420p');
    args.push('-b:v', `${rendition.bitrate}k`, '-maxrate', `${rendition.maxrate}k`, '-bufsize', `${rendition.bufsize}k`, '-sc_threshold', '0');
  }
  return args;
}

function hlsMuxerArgs(segmentSeconds: number, startSegment: number, dir: string, playlist: string): string[] {
  return [
    '-f', 'hls', '-hls_time', String(segmentSeconds), '-hls_playlist_type', 'vod', '-hls_list_size', '0',
    '-hls_segment_type', 'mpegts', '-hls_flags', 'independent_segments+temp_file', '-start_number', String(startSegment),
    '-hls_segment_filename', path.join(dir, 'seg-%05d.ts'), path.join(dir, playlist),
  ];
}
