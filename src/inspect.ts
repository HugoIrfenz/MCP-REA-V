import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { ffmpeg, hyperframes, probe, type Media } from './media.js';
import { area, display, id, jsonFile, referencePath, saveJson, within } from './workspace.js';

interface Cut { t: number; frame: number; change?: number }
interface Sound { bpm?: number | null; strong_onsets?: number[]; onsets?: number }
interface VisualCuts { cuts: Cut[]; shots?: unknown[] }
interface FrameSheets { sheets?: string[] }
interface Events { sound?: Sound; strip?: string; windows?: unknown[] }

function measuredNumber(value: string | undefined) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

async function inspectAudio(file: string, folder: string, media: Media, signal?: AbortSignal) {
  if (media.audio.length === 0) return { status: 'absent' as const };
  const log = join(folder, 'audio-ffmpeg.log');
  const { stderr } = await ffmpeg(['-nostats', '-protocol_whitelist', 'file', '-i', file, '-map', '0:a:0',
    '-af', 'silencedetect=noise=-40dB:d=0.2,ebur128=peak=true:framelog=verbose', '-f', 'null', '-'], { signal, log });
  const intervals: { start_seconds: number; end_seconds: number }[] = [];
  let start: number | undefined;
  for (const match of stderr.matchAll(/silence_(start|end): ([\d.e+-]+)/g)) {
    const time = Number(match[2]);
    if (match[1] === 'start') start = time;
    else if (start !== undefined) {
      intervals.push({ start_seconds: start, end_seconds: time });
      start = undefined;
    }
  }
  const loudness = stderr.split('Integrated loudness:').at(-1) ?? '';
  const integrated = measuredNumber(loudness.match(/\bI:\s*([\d.+-]+)\s+LUFS/)?.[1]);
  const peakLine = loudness.match(/True peak:\s*Peak:\s*(\S+)\s*dBFS/)?.[1];
  const peak = measuredNumber(peakLine);
  const waveform = join(folder, 'waveform.png');
  const result = {
    status: peakLine === '-inf' ? 'silent' as const : 'measured' as const,
    track: media.audio[0].index,
    integrated_lufs: integrated,
    true_peak_dbtp: peak,
    silence_threshold_db: -40,
    silence_min_seconds: 0.2,
    silence_intervals: intervals,
    waveform: null as string | null,
    log: display(log),
  };
  try {
    await ffmpeg(['-v', 'error', '-protocol_whitelist', 'file', '-i', file, '-filter_complex',
      '[0:a:0]showwavespic=s=1100x170:colors=white,format=rgb24[wave]', '-map', '[wave]', '-frames:v', '1',
      '-y', waveform], { signal });
    result.waveform = display(waveform);
  } catch (error) {
    if (signal?.aborted) throw error;
    result.waveform = null;
  }
  return result;
}

export interface Inspection {
  schema_version: 1;
  run_id: string;
  reference: string;
  metadata: Media;
  cuts: Cut[];
  audio: (Awaited<ReturnType<typeof inspectAudio>> | { status: 'unmeasured' }) & { event_map: Sound | null };
  artifacts: { report: string; contact_sheets: string[]; event_strip: string | null };
  warnings: string[];
}

export async function inspectReference(path: string, interval = 2, signal?: AbortSignal): Promise<Inspection> {
  if (!Number.isFinite(interval) || interval < 0.25 || interval > 60) throw new Error('Sample interval must be 0.25–60 seconds.');
  const file = await referencePath(path);
  const media = await probe(file, signal);
  const runId = randomUUID();
  const folder = join(await area('runs'), runId);
  await mkdir(folder);

  async function measure<T>(operation: string, args: string[]): Promise<T> {
    const output = await hyperframes(['measure', operation, file, ...args], { cwd: folder, signal });
    const result = JSON.parse(output.stdout) as T;
    await saveJson(join(folder, `${operation}.json`), result);
    return result;
  }

  const sampleInterval = Math.max(interval, media.seconds / 120);
  const [cuts, frames, events, audio] = await Promise.allSettled([
    measure<VisualCuts>('cuts', []),
    measure<FrameSheets>('frames', ['--every', String(sampleInterval), '--width', '360', '--output', join(folder, 'frames')]),
    measure<Events>('events', ['--map', '--output', join(folder, 'events')]),
    inspectAudio(file, folder, media, signal),
  ]);
  signal?.throwIfAborted();
  const warnings: string[] = [];
  for (const [name, result] of Object.entries({ cuts, frames, events, audio })) {
    if (result.status === 'rejected') warnings.push(`${name}: ${String(result.reason).slice(0, 500)}`);
  }
  if (sampleInterval !== interval) warnings.push(`Overview sampling was set to ${sampleInterval.toFixed(2)} s to keep the report compact.`);
  const eventMap = events.status === 'fulfilled' ? events.value : null;
  const report: Inspection = {
    schema_version: 1, run_id: runId, reference: display(file), metadata: media,
    cuts: cuts.status === 'fulfilled' ? cuts.value.cuts ?? [] : [],
    audio: { ...(audio.status === 'fulfilled' ? audio.value : { status: 'unmeasured' as const }),
      event_map: media.audio.length ? eventMap?.sound ?? null : null },
    artifacts: {
      report: display(join(folder, 'inspection.json')),
      contact_sheets: frames.status === 'fulfilled' ? (frames.value.sheets ?? []).map(display) : [],
      event_strip: eventMap?.strip ? display(eventMap.strip) : null,
    },
    warnings,
  };
  await saveJson(join(folder, 'inspection.json'), report);
  return report;
}

export async function getInspection(runId: string): Promise<Inspection> {
  const folder = await within(await area('runs'), id(runId));
  const report = await jsonFile<Inspection>(await within(folder, 'inspection.json'));
  if (report.schema_version !== 1 || report.run_id !== runId) throw new Error('Invalid inspection report.');
  return report;
}
