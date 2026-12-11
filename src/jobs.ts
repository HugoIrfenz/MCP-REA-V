import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { hyperframes } from './media.js';
import { renderExact } from './projects.js';
import { area, display, id, jsonFile, projectPath, saveJson, within } from './workspace.js';

export type RenderMode = 'hyperframes' | 'exact';
interface Job {
  render_id: string;
  project: string;
  mode: RenderMode;
  status: 'running' | 'succeeded' | 'failed' | 'interrupted';
  owner_pid: number;
  log: string;
  output?: string;
  verification?: string;
  error?: string;
}

const active = new Map<string, AbortController>();

export function stopRenders() {
  for (const controller of active.values()) controller.abort();
}

export async function startRender(project: string, mode: RenderMode = 'hyperframes') {
  if (mode !== 'hyperframes' && mode !== 'exact') throw new Error('Expected hyperframes or exact render mode.');
  const folder = await projectPath(project);
  const renderId = randomUUID();
  const jobFolder = join(await area('runs'), renderId);
  await mkdir(jobFolder);
  const manifestPath = join(jobFolder, 'render.json');
  const log = join(jobFolder, 'render.log');
  const output = join(jobFolder, `${project}.mp4`);
  const state: Job = { render_id: renderId, project, mode, status: 'running', owner_pid: process.pid, log: display(log) };
  const controller = new AbortController();
  const { signal } = controller;
  await saveJson(manifestPath, state);
  active.set(renderId, controller);
  const completion = (async (): Promise<Job> => {
    try {
      if (mode === 'exact') {
        state.verification = await renderExact(folder, output, signal, log);
      } else {
        await hyperframes(['render', folder, '--output', output], { cwd: folder, signal, log, timeout: 900_000 });
      }
      state.output = display(output);
      state.status = 'succeeded';
    } catch (error) {
      state.status = signal.aborted ? 'interrupted' : 'failed';
      state.error = error instanceof Error ? error.message : String(error);
      await writeFile(log, `\n${state.error}\n`, { flag: 'a' });
    } finally {
      active.delete(renderId);
    }
    await saveJson(manifestPath, state);
    return state;
  })();
  // The MCP call returns the ID immediately. Persist background failures when possible.
  void completion.catch(error => console.error(error));
  return { state: { ...state }, completion };
}

export async function renderStatus(renderId: string) {
  const folder = await within(await area('runs'), id(renderId));
  const file = await within(folder, 'render.json');
  const state = await jsonFile<Job>(file);
  if (state.status !== 'running') return state;
  try {
    process.kill(state.owner_pid, 0);
    return state;
  } catch (failure) {
    if ((failure as NodeJS.ErrnoException).code !== 'ESRCH') throw failure;
    const current = await jsonFile<Job>(file);
    if (current.status !== 'running') return current;
    const interrupted: Job = { ...current, status: 'interrupted', error: 'The process owning this render exited.' };
    await saveJson(file, interrupted);
    return interrupted;
  }
}
