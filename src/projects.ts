import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, cp, mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';
import { getInspection } from './inspect.js';
import { ffmpeg, hyperframes, probe, rate, verifyFrameClock, type Media } from './media.js';
import { area, display, jsonFile, packageRoot, projectPath, referencePath, saveJson, slug, within } from './workspace.js';

interface Shot { first_frame: number; end_frame: number }
interface Manifest {
  schema_version: 1;
  inspection_id: string;
  source: string;
  metadata: Media;
  frame_count: number;
  shots: Shot[];
  files: Record<string, string>;
}

function sha256(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    createReadStream(file).on('error', reject).on('data', bytes => hash.update(bytes)).on('end', () => resolve(hash.digest('hex')));
  });
}

async function inNewProject<T>(name: string, populate: (directory: string) => Promise<T>) {
  const folder = join(await area('projects'), slug(name));
  try {
    await mkdir(folder);
  } catch (failure) {
    if ((failure as NodeJS.ErrnoException).code === 'EEXIST') {
      return { project: display(await projectPath(name)), created: false as const };
    }
    throw failure;
  }
  try {
    return { project: display(folder), created: true as const, details: await populate(folder) };
  } catch (failure) {
    await rm(folder, { recursive: true, force: true });
    throw failure;
  }
}

export function createProject(name: string, template = 'meong-monokrom') {
  if (template !== 'meong-monokrom') throw new Error('Available template: meong-monokrom.');
  return inNewProject(name, async directory => {
    const source = join(packageRoot, 'examples', template);
    for (const entry of await readdir(source)) {
      await cp(join(source, entry), join(directory, entry), { recursive: true, errorOnExist: true, force: false });
    }
    return { template };
  });
}

function clock(frame: number, fps: string) {
  return (frame / rate(fps)).toFixed(9).replace(/\.?0+$/, '') || '0';
}

function assertExactSource(media: Media) {
  const video = media.video;
  if (video.pix_fmt !== 'yuv420p' || video.width % 2 || video.height % 2 || video.side_data_list?.some(side => side.rotation)) {
    throw new Error('Exact MP4 currently requires unrotated 8-bit yuv420p video with even dimensions.');
  }
  if (media.audio.length > 1 || (media.audio.length === 1 && media.audio[0].codec_name !== 'aac')) {
    throw new Error('Exact MP4 currently supports one AAC mix or a silent reference.');
  }
}

export async function rebuildReference(runId: string, rawName: string, markers: number[] = [], signal?: AbortSignal) {
  const name = slug(rawName);
  const report = await getInspection(runId);
  const file = await referencePath(report.reference);
  const media = await probe(file, signal);
  assertExactSource(media);
  const frames = await verifyFrameClock(file, media, signal);
  if (markers.some(frame => !Number.isSafeInteger(frame) || frame <= 0 || frame >= frames)) {
    throw new Error('Markers must be integer source frame numbers between the first and last frame.');
  }
  const cuts = [...new Set([0, ...report.cuts.map(cut => cut.frame)
    .filter(frame => Number.isSafeInteger(frame) && frame > 0 && frame < frames), ...markers, frames])].sort((a, b) => a - b);
  if (cuts.length > 65) throw new Error('This first exact exporter supports up to 64 shots. Use a shorter reference.');
  const shots = cuts.slice(0, -1).map((frame, index) => ({ first_frame: frame, end_frame: cuts[index + 1] }));
  return inNewProject(name, async folder => {
    await mkdir(join(folder, 'assets'));
    await mkdir(join(folder, 'compositions'));
    const source = `assets/reference${extname(file).toLowerCase()}`;
    await copyFile(file, join(folder, source));
    const audio = 'assets/reference-mix.m4a';
    if (media.audio.length > 0) {
      await ffmpeg(['-v', 'error', '-protocol_whitelist', 'file', '-i', file, '-map', `0:${media.audio[0].index}`,
        '-c', 'copy', '-y', join(folder, audio)], { signal });
    }
    const { width, height } = media.video;
    const duration = clock(frames, media.fps);
    const layout = `data-width="${width}" data-height="${height}"`;
    const mounts = [];
    const files = [source, 'index.html', ...(media.audio.length ? [audio] : [])];
    for (const [index, shot] of shots.entries()) {
      const key = `shot-${String(index + 1).padStart(2, '0')}`;
      const path = `compositions/${key}.html`;
      const start = clock(shot.first_frame, media.fps);
      const length = clock(shot.end_frame - shot.first_frame, media.fps);
      mounts.push(`    <div id="${key}" class="shot" data-composition-id="${key}" data-composition-src="${path}" ${layout} data-start="${start}" data-duration="${length}" data-track-index="0"></div>`);
      await writeFile(join(folder, path), `<template>
  <div data-composition-id="${key}" ${layout} data-no-timeline data-duration="${length}">
    <video id="${key}-plate" class="clip plate" src="../${source}" data-start="0" data-duration="${length}" data-media-start="${start}" data-track-index="0" data-has-audio="false" muted playsinline></video>
  </div>
</template>\n`);
      files.push(path);
    }
    const audioTag = media.audio.length ? `\n    <audio id="reference-mix" class="clip" src="${audio}" data-start="0" data-duration="${duration}" data-track-index="1" data-volume="1"></audio>` : '';
    await writeFile(join(folder, 'index.html'), `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <title>${name}</title>
  <style>
    body { margin: 0; background: #000; }
    #video { position: relative; width: ${width}px; height: ${height}px; overflow: hidden; }
    .shot, .plate { position: absolute; inset: 0; width: 100%; height: 100%; }
    .plate { object-fit: fill; }
  </style>
</head>
<body>
  <main id="video" data-composition-id="${name}" ${layout} data-no-timeline data-fps="${media.fps}" data-start="0" data-duration="${duration}">
${mounts.join('\n')}${audioTag}
  </main>
</body>
</html>\n`);
    const manifest: Manifest = { schema_version: 1, source, inspection_id: runId, metadata: media,
      frame_count: frames, shots, files: Object.fromEntries(await Promise.all(files.map(async path => [path, await sha256(join(folder, path))]))) };
    await saveJson(join(folder, 'timeline.json'), manifest);
    await saveJson(join(folder, 'audio-cues.json'), { tracks: media.audio.length ? [{ track: 'reference_mix', asset: audio,
      start_seconds: 0, duration_seconds: Number(duration), gain_db: 0, fade_in_seconds: 0, fade_out_seconds: 0,
      evidence: 'Original mixed AAC track' }] : [] });
    return { shots: shots.length, frames, fps: media.fps, duration: Number(duration) };
  });
}

export async function checkProject(name: string, signal?: AbortSignal) {
  const folder = await projectPath(name);
  const checkFolder = join(await area('runs'), randomUUID());
  await mkdir(checkFolder);
  const log = join(checkFolder, 'check.log');
  const result = await hyperframes(['check', folder, '--json'], { cwd: folder, signal, log, acceptExitCode: 1 });
  const raw = JSON.parse(result.stdout) as { ok: boolean; browserSkipped?: boolean; lint?: unknown; runtime?: unknown };
  const report = join(checkFolder, 'check.json');
  await saveJson(report, raw);
  return { ok: raw.ok && !raw.browserSkipped, browserSkipped: raw.browserSkipped ?? false, report: display(report) };
}

async function frameHashes(file: string, stream: number, signal?: AbortSignal) {
  const { stdout } = await ffmpeg(['-v', 'error', '-protocol_whitelist', 'file', '-noautorotate', '-i', file, '-map', `0:${stream}`,
    '-an', '-fps_mode', 'passthrough', '-c:v', 'rawvideo', '-threads:v', '1', '-f', 'framehash', '-hash', 'sha256', '-'], { signal });
  const timeBase = stdout.match(/^#tb\s+0:\s+(\S+)/m)?.[1];
  return { timeBase, frames: stdout.split('\n').filter(line => /^\s*0,/.test(line)).map(line => {
    const [, , timestamp, , , hash] = line.split(',').map(part => part.trim());
    return { timestamp: Number(timestamp) * rate(timeBase ?? '0/0'), hash };
  }) };
}

async function audioHash(file: string, stream: number, signal?: AbortSignal) {
  const { stdout } = await ffmpeg(['-v', 'error', '-protocol_whitelist', 'file', '-i', file, '-map', `0:${stream}`, '-vn',
    '-c:a', 'pcm_s24le', '-f', 'hash', '-hash', 'sha256', '-'], { signal });
  return stdout.trim();
}

export async function renderExact(folder: string, output: string, signal: AbortSignal, log: string) {
  const manifest = await jsonFile<Manifest>(await within(folder, 'timeline.json'));
  if (manifest.schema_version !== 1) throw new Error('Unknown frame manifest version.');
  for (const [path, hash] of Object.entries(manifest.files)) {
    if (await sha256(await within(folder, path)) !== hash) {
      throw new Error(`The reference project has edits in ${path}. Use HyperFrames render mode to include them.`);
    }
  }
  const source = await within(folder, manifest.source);
  const media = await probe(source, signal);
  assertExactSource(media);
  const count = manifest.shots.length;
  if (count < 1 || count > 64 || manifest.shots.some(({ first_frame, end_frame }, i) =>
    !Number.isSafeInteger(first_frame) || !Number.isSafeInteger(end_frame) || end_frame <= first_frame ||
    first_frame !== (i ? manifest.shots[i - 1].end_frame : 0)) || manifest.shots[count - 1].end_frame !== manifest.frame_count) {
    throw new Error('Expected a contiguous, full-length reference timeline.');
  }
  const split = count === 1 ? [] : [`[0:${media.video.index}]split=${count}${manifest.shots.map((_, i) => `[s${i}]`).join('')}`];
  const shotFilters = manifest.shots.map(({ first_frame, end_frame }, i) =>
    `[${count === 1 ? `0:${media.video.index}` : `s${i}`}]trim=start_frame=${first_frame}:end_frame=${end_frame},setpts=PTS-STARTPTS[p${i}]`);
  const concatenate = `${manifest.shots.map((_, i) => `[p${i}]`).join('')}concat=n=${count}:v=1:a=0[out]`;
  const color = Object.entries({ '-color_range': media.video.color_range, '-colorspace': media.video.color_space,
    '-color_trc': media.video.color_transfer, '-color_primaries': media.video.color_primaries })
    .flatMap(([option, value]) => value && value !== 'unknown' ? [option, value] : []);
  const partial = join(dirname(output), 'pending.mp4');
  try {
  await ffmpeg(['-v', 'info', '-protocol_whitelist', 'file', '-noautorotate', '-i', source, '-filter_complex',
      [...split, ...shotFilters, concatenate].join(';'), '-map', '[out]', ...(media.audio.length ? ['-map', `0:${media.audio[0].index}`] : []),
      '-c:v', 'libx264', '-preset', 'fast', '-qp', '0', '-pix_fmt', 'yuv420p', '-fps_mode', 'cfr', '-r', media.fps,
      ...color, '-c:a', 'copy', '-movflags', '+faststart', '-y', partial], { signal, log, timeout: 900_000 });
    const built = await probe(partial, signal);
    const [before, after, audioBefore, audioAfter] = await Promise.all([
      frameHashes(source, media.video.index, signal), frameHashes(partial, built.video.index, signal),
      media.audio[0] ? audioHash(source, media.audio[0].index, signal) : null,
      built.audio[0] ? audioHash(partial, built.audio[0].index, signal) : null,
    ]);
    let matchedFrames = 0;
    let matchedTimestamps = 0;
    before.frames.forEach((row, i) => {
      if (row.hash === after.frames[i]?.hash) matchedFrames += 1;
      if (Math.abs(row.timestamp - (after.frames[i]?.timestamp ?? Infinity)) < 1e-6) matchedTimestamps += 1;
    });
    const audioMatches = audioBefore === audioAfter && (media.audio[0]?.start_time ?? '0') === (built.audio[0]?.start_time ?? '0');
    const verification = {
      passed: before.frames.length === manifest.frame_count && after.frames.length === manifest.frame_count &&
        matchedFrames === manifest.frame_count && matchedTimestamps === manifest.frame_count && audioMatches,
      frame_count_source: before.frames.length, frame_count_output: after.frames.length, frames_identical: matchedFrames,
      timestamps_identical: matchedTimestamps, audio_pcm_identical: audioMatches, audio_sha256_source: audioBefore,
      audio_sha256_output: audioAfter, frame_size: [built.video.width, built.video.height], fps: built.fps,
      duration_seconds: built.seconds, shots: manifest.shots,
    };
    const report = join(dirname(output), 'verification.json');
    await saveJson(report, verification);
    if (!verification.passed) throw new Error(`Frame/audio comparison did not match. See ${display(report)}.`);
    await rename(partial, output);
    return display(report);
  } finally {
    await rm(partial, { force: true });
  }
}
