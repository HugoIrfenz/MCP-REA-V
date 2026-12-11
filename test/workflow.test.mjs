import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { promisify } from 'node:util';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const exec = promisify(execFile);
const ffmpeg = process.env.MEONG_FFMPEG || process.env.HYPERFRAMES_FFMPEG_PATH || 'ffmpeg';
const server = resolve('dist/server.js');

async function connect(workspace, mode) {
  const client = new Client({ name: 'meong-smoke', version: '1.0.0' }, { versionNegotiation: { mode } });
  const transport = new StdioClientTransport({ command: process.execPath, args: [server],
    env: { ...process.env, MEONG_WORKSPACE: workspace, DO_NOT_TRACK: '1' } });
  await client.connect(transport);
  return client;
}

async function invoke(client, name, args) {
  const result = await client.callTool({ name, arguments: args });
  assert.equal(result.isError, undefined, result.content[0]?.text);
  return JSON.parse(result.content[0].text);
}

test('stdio protocols and local lossless reference workflow', { timeout: 120_000 }, async () => {
  const workspace = await mkdtemp(join(tmpdir(), 'meong-test-'));
  try {
    await mkdir(join(workspace, 'references'));
    const reference = join(workspace, 'references', 'fixture.mp4');
    await exec(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'color=red:s=96x160:r=30:d=1',
      '-f', 'lavfi', '-i', 'color=blue:s=96x160:r=30:d=1', '-f', 'lavfi', '-i', 'sine=f=880:sample_rate=44100:d=2',
      '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0[v]', '-map', '[v]', '-map', '2:a', '-c:v', 'libx264',
      '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', reference]);
    await exec(ffmpeg, ['-v', 'error', '-i', reference, '-c:v', 'copy', '-an', join(workspace, 'references', 'silent.mp4')]);
    await writeFile(join(workspace, 'references', 'broken.mp4'), 'not a video');

    const modern = await connect(workspace, 'auto');
    try {
      assert.equal(modern.getProtocolEra(), 'modern');
      const { tools } = await modern.listTools();
      assert.deepEqual(tools.map(item => item.name).sort(), ['check_project', 'create_project', 'inspect_reference',
        'rebuild_reference', 'render_status', 'start_render']);
      const prompt = await modern.getPrompt({ name: 'remix_reference', arguments: { reference: 'references/fixture.mp4', topic: 'Meong' } });
      assert.match(prompt.messages[0].content.text, /audio-cues\.json/);
      const rejects = await modern.callTool({ name: 'inspect_reference', arguments: { path: 'references/../secret.mp4' } });
      assert.equal(rejects.isError, true);
      const broken = await modern.callTool({ name: 'inspect_reference', arguments: { path: 'references/broken.mp4' } });
      assert.equal(broken.isError, true);
      const report = await invoke(modern, 'inspect_reference', { path: 'references/fixture.mp4', sample_seconds: 1 });
      assert.equal(report.metadata.frame_count, 60);
      assert.equal(report.audio.status, 'measured');
      assert.ok(report.artifacts.contact_sheets.length);
      const rebuild = await invoke(modern, 'rebuild_reference', { run_id: report.run_id, name: 'fixture-rebuild', markers: [12, 45] });
      assert.equal(rebuild.details.frames, 60);
      assert.ok(rebuild.details.shots >= 3);
      let job = await invoke(modern, 'start_render', { project: 'fixture-rebuild', mode: 'exact' });
      assert.equal(job.status, 'running');
      for (let attempts = 0; job.status === 'running' && attempts < 40; attempts += 1) {
        await wait(250);
        job = await invoke(modern, 'render_status', { render_id: job.render_id });
      }
      assert.equal(job.status, 'succeeded', job.error);
      const verification = JSON.parse(await readFile(join(workspace, job.verification), 'utf8'));
      assert.equal(verification.frames_identical, 60);
      assert.equal(verification.timestamps_identical, 60);
      assert.equal(verification.audio_pcm_identical, true);
    } finally {
      await modern.close();
    }

    const legacy = await connect(workspace, 'legacy');
    try {
      assert.equal(legacy.getProtocolEra(), 'legacy');
      assert.equal((await legacy.listTools()).tools.length, 6);
      const report = await invoke(legacy, 'inspect_reference', { path: 'references/silent.mp4', sample_seconds: 1 });
      assert.equal(report.audio.status, 'absent');
      assert.equal(report.audio.event_map, null);
      await invoke(legacy, 'create_project', { name: 'do-not-overwrite' });
      const entry = join(workspace, 'projects', 'do-not-overwrite', 'index.html');
      await writeFile(entry, '<!-- user edit -->');
      const again = await invoke(legacy, 'create_project', { name: 'do-not-overwrite' });
      assert.equal(again.created, false);
      assert.equal(await readFile(entry, 'utf8'), '<!-- user edit -->');
    } finally {
      await legacy.close();
    }
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});
