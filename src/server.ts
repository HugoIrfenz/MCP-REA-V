import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod/v4';
import { inspectReference } from './inspect.js';
import { renderStatus, startRender, stopRenders } from './jobs.js';
import { checkProject, createProject, rebuildReference } from './projects.js';
import { area, idPattern, packageRoot, slugPattern, within, workspaceRoot } from './workspace.js';

const name = z.string().regex(slugPattern);
const id = z.string().regex(idPattern);
const examplePrompt = await readFile(join(packageRoot, 'docs', 'base-prompt-hyperframes.md'), 'utf8');
const productionPrompt = examplePrompt.slice(examplePrompt.indexOf('## Cara kerja'));

type ToolContent = { type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string };

function response(data: object) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }] };
}

async function tool(action: () => Promise<{ content: ToolContent[] }>) {
  try {
    return await action();
  } catch (failure) {
    const text = failure instanceof Error ? failure.message : String(failure);
    return { isError: true, content: [{ type: 'text' as const, text }] };
  }
}

await serveStdio(() => {
  const server = new McpServer({ name: 'meong-video', version: '0.1.0' });
  server.registerTool('inspect_reference', {
    description: 'Analyze a local video under references/. Writes metadata, candidate cuts, time-stamped frames, audio onset/silence/loudness and waveform to runs/.',
    inputSchema: {
      path: z.string().min(1).max(256),
      sample_seconds: z.number().min(0.25).max(60).optional(),
      include_sheet: z.boolean().optional(),
    },
  }, ({ path, sample_seconds, include_sheet }, context) => tool(async () => {
    const report = await inspectReference(path, sample_seconds, context.mcpReq.signal);
    const audio = report.audio;
    const compact = response({ ...report, cuts: report.cuts.slice(0, 40), cut_count: report.cuts.length,
      audio: { ...audio, ...('silence_intervals' in audio ? { silence_intervals: audio.silence_intervals.slice(0, 40),
        silence_count: audio.silence_intervals.length } : {}),
      event_map: audio.event_map ? { ...audio.event_map, strong_onsets: audio.event_map.strong_onsets?.slice(0, 40) } : null } });
    const sheet = report.artifacts.contact_sheets[0];
    if (!sheet || !include_sheet) return compact;
    const file = await within(await area('runs'), join(workspaceRoot, sheet));
    if ((await stat(file)).size > 1_000_000) return compact;
    return { content: [...compact.content, { type: 'image' as const, mimeType: 'image/jpeg', data: (await readFile(file)).toString('base64') }] };
  }));
  server.registerTool('create_project', {
    description: 'Create an editable HyperFrames project from the meong-monokrom template. Preserves an existing project.',
    inputSchema: { name, template: z.literal('meong-monokrom').optional() },
  }, ({ name, template }) => tool(async () => response(await createProject(name, template))));
  server.registerTool('rebuild_reference', {
    description: 'Create a frame-aligned HyperFrames timeline with shot subcompositions and a separate reference audio mix. Frame markers supplement detected cuts. Pixels and audio in the original media remain flattened.',
    inputSchema: { run_id: id, name, markers: z.array(z.number().int().positive()).max(64).optional() },
  }, ({ run_id, name, markers }, context) => tool(async () => response(await rebuildReference(run_id, name, markers, context.mcpReq.signal))));
  server.registerTool('check_project', {
    description: 'Run the local HyperFrames lint and browser check and write its report under runs/.',
    inputSchema: { project: name },
  }, ({ project }, context) => tool(async () => response(await checkProject(project, context.mcpReq.signal))));
  server.registerTool('start_render', {
    description: 'Start a local MP4 render and return a job ID. hyperframes renders editable compositions. exact assembles an unchanged reference timeline and verifies decoded frames and audio.',
    inputSchema: { project: name, mode: z.enum(['hyperframes', 'exact']).optional() },
  }, ({ project, mode }) => tool(async () => response((await startRender(project, mode)).state)));
  server.registerTool('render_status', {
    description: 'Check a render job and get the output, logs and verification report when available.',
    inputSchema: { render_id: id },
  }, ({ render_id }) => tool(async () => response(await renderStatus(render_id))));
  server.registerPrompt('remix_reference', {
    description: 'Use the shared production prompt for an editable motion-graphics remix.',
    argsSchema: { reference: z.string(), topic: z.string(), format: z.string().optional(), audio: z.string().optional() },
  }, ({ reference, topic, format, audio }) => ({ messages: [{ role: 'user' as const,
    content: { type: 'text' as const, text: `Bikin proyek HyperFrames yang bisa diedit.\nReferensi: ${reference}\nTopik: ${topic}\nFormat: ${format ?? 'ikuti brief dan referensi'}\nAudio: ${audio ?? 'teks layar dan efek yang terukur'}\n\n${productionPrompt}` } }] }));
  return server;
});

process.stdin.once('end', stopRenders);
process.once('SIGINT', stopRenders);
process.once('SIGTERM', stopRenders);
