import path from 'node:path';
import { getSettings } from '../settings/settings.service.js';
import { type Accel } from '../../media/hwaccel.js';
import { isAudioOnly, outputSize } from '../../media/renditions.js';
import type { Rendition } from '../../media/renditions.js';
import type { TranscodeJobPlan, TranscodeSource } from './transcode.types.js';

export function buildFfmpegArgs(job: TranscodeJobPlan, accel: Accel | null, seconds?: number): string[] {
  const { source, rendition, segmentSeconds, startSegment, dir } = job;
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

  // Bound input as well as output, even if no keyframe arrives in the clip.
  if (job.preview) args.push('-t', String(job.preview.seconds));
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
  if (job.preview) {
    if (source.transport?.copyAudio) args.push('-bsf:a', 'aac_adtstoasc');
    args.push('-t', String(job.preview.seconds), '-movflags', '+faststart', '-f', 'mp4', job.preview.temporary);
    return args;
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
