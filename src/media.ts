import { execFile } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execute = promisify(execFile);
export const ffmpegBin = process.env.MEONG_FFMPEG || process.env.HYPERFRAMES_FFMPEG_PATH || 'ffmpeg';
export const ffprobeBin = process.env.MEONG_FFPROBE || process.env.HYPERFRAMES_FFPROBE_PATH || 'ffprobe';
const hyperframesBin = join(dirname(fileURLToPath(import.meta.resolve('hyperframes/package.json'))), 'bin', 'hyperframes.mjs');

interface CommandOptions {
  cwd?: string;
  timeout?: number;
  signal?: AbortSignal;
  log?: string;
  acceptExitCode?: number;
}

export async function command(executable: string, args: string[], options: CommandOptions = {}) {
  try {
    const result = await execute(executable, args, {
      cwd: options.cwd,
      timeout: options.timeout ?? 300_000,
      signal: options.signal,
      maxBuffer: 32 * 1024 * 1024,
      windowsHide: true,
      env: { ...process.env, DO_NOT_TRACK: '1', HYPERFRAMES_FFMPEG_PATH: ffmpegBin === 'ffmpeg' ? '' : ffmpegBin,
        HYPERFRAMES_FFPROBE_PATH: ffprobeBin === 'ffprobe' ? '' : ffprobeBin },
    });
    if (options.log) await writeFile(options.log, `${result.stdout}\n${result.stderr}`);
    return result;
  } catch (failure) {
    const error = failure as Error & { stderr?: string; stdout?: string; code?: string; killed?: boolean };
    if (options.log) {
      await mkdir(dirname(options.log), { recursive: true });
      await writeFile(options.log, `${error.stdout || ''}\n${error.stderr || error.message}`);
    }
    if ((failure as { code?: unknown }).code === options.acceptExitCode && options.acceptExitCode !== undefined) {
      return { stdout: error.stdout ?? '', stderr: error.stderr ?? '' };
    }
    const detail = (error.stderr || error.stdout || error.message).trim().split('\n').slice(-6).join('\n');
    throw new Error(error.code === 'ENOENT' ? `Cannot launch ${executable}. Check the installation and PATH.` :
      error.killed ? `${executable} was stopped or timed out.` : detail.slice(-1300), { cause: error });
  }
}

export function hyperframes(args: string[], options?: CommandOptions) {
  return command(process.execPath, [hyperframesBin, ...args], options);
}

export function ffmpeg(args: string[], options?: CommandOptions) {
  return command(ffmpegBin, ['-nostdin', '-hide_banner', ...args], options);
}

interface Stream {
  index: number;
  codec_type: string;
  codec_name?: string;
  width?: number;
  height?: number;
  pix_fmt?: string;
  avg_frame_rate?: string;
  r_frame_rate?: string;
  time_base?: string;
  start_time?: string;
  duration?: string;
  nb_frames?: string;
  sample_rate?: string;
  channels?: number;
  color_range?: string;
  color_space?: string;
  color_transfer?: string;
  color_primaries?: string;
  side_data_list?: { rotation?: number }[];
  disposition?: { attached_pic?: number };
}

export interface Media {
  video: Stream & { width: number; height: number };
  audio: Stream[];
  seconds: number;
  fps: string;
  frame_count: number | null;
}

export async function probe(file: string, signal?: AbortSignal): Promise<Media> {
  const result = await command(ffprobeBin, ['-v', 'error', '-protocol_whitelist', 'file', '-show_streams',
    '-show_format', '-of', 'json', file], { signal });
  const info = JSON.parse(result.stdout) as { streams: Stream[]; format: { duration?: string; format_name: string } };
  if (!/\b(?:mov|mp4|matroska|webm)\b/.test(info.format.format_name)) throw new Error('Unrecognized video container.');
  const video = info.streams.find(item => item.codec_type === 'video' && !item.disposition?.attached_pic);
  if (!video || !video.width || !video.height) throw new Error('The container has no usable video track.');
  const seconds = Number(video.duration ?? info.format.duration);
  if (!Number.isFinite(seconds) || seconds <= 0) throw new Error('The video duration could not be read.');
  const fps = video.avg_frame_rate && video.avg_frame_rate !== '0/0' ? video.avg_frame_rate : video.r_frame_rate ?? '0/0';
  const frames = Number(video.nb_frames);
  return { video: { ...video, width: video.width, height: video.height },
    audio: info.streams.filter(item => item.codec_type === 'audio'), seconds, fps,
    frame_count: Number.isSafeInteger(frames) && frames > 0 ? frames : null };
}

export function rate(rational: string): number {
  const [numerator, denominator] = rational.split('/').map(Number);
  return numerator / (denominator ?? 1);
}

export async function verifyFrameClock(file: string, media: Media, signal?: AbortSignal) {
  const clock = rate(media.video.time_base ?? '0/0');
  const fps = rate(media.fps);
  if (!Number.isFinite(fps) || !Number.isFinite(clock) || fps <= 0 || clock <= 0) {
    throw new Error('The source does not have a readable frame clock.');
  }
  const result = await command(ffprobeBin, ['-v', 'error', '-protocol_whitelist', 'file', '-select_streams', `${media.video.index}`,
    '-show_frames', '-show_entries', 'frame=best_effort_timestamp', '-of', 'json', file], { signal });
  const frames = (JSON.parse(result.stdout) as { frames: { best_effort_timestamp?: number }[] }).frames;
  if (frames.length === 0 || frames.some((frame, index) =>
    frame.best_effort_timestamp === undefined || Math.abs(frame.best_effort_timestamp * clock - index / fps) > clock + 1e-6)) {
    throw new Error('Exact assembly requires zero-based, constant-frame-rate input. Inspect or remix this reference instead.');
  }
  return frames.length;
}
