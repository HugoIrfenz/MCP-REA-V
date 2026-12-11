import { parseArgs } from 'node:util';
import { inspectReference } from './inspect.js';
import { renderStatus, startRender, stopRenders, type RenderMode } from './jobs.js';
import { checkProject, createProject, rebuildReference } from './projects.js';

function required(value: string | undefined, label: string) {
  if (!value) throw new Error(`Missing ${label}. Run npm run video -- help.`);
  return value;
}

async function main() {
  const [action, ...args] = process.argv.slice(2);
  const { values, positionals: [subject] } = parseArgs({ args, allowPositionals: true,
    options: { 'sample-seconds': { type: 'string' }, template: { type: 'string' }, mode: { type: 'string' },
      inspection: { type: 'string' }, markers: { type: 'string' } } });
  switch (action) {
    case 'inspect': return inspectReference(required(subject, 'reference path'), Number(values['sample-seconds'] ?? 2));
    case 'create': return createProject(required(subject, 'project name'), values.template);
    case 'rebuild': return rebuildReference(required(values.inspection, '--inspection'), required(subject, 'project name'),
      values.markers?.split(',').map(Number));
    case 'check': return checkProject(required(subject, 'project name'));
    case 'render': {
      const result = await (await startRender(required(subject, 'project name'), values.mode as RenderMode | undefined)).completion;
      if (result.status !== 'succeeded') process.exitCode = 1;
      return result;
    }
    case 'status': return renderStatus(required(subject, 'render ID'));
    case undefined:
    case 'help': return `inspect <references/file.mp4> [--sample-seconds 2]\ncreate <project>\nrebuild <project> --inspection <run-id> [--markers 90,240]\ncheck <project>\nrender <project> [--mode exact|hyperframes]\nstatus <render-id>`;
    default: throw new Error(`Unknown command ${action}. Run npm run video -- help.`);
  }
}

process.once('SIGINT', stopRenders);
process.once('SIGTERM', stopRenders);
main().then(result => console.log(typeof result === 'string' ? result : JSON.stringify(result, null, 2)))
  .catch(error => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
