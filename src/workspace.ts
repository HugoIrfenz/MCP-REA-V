import { randomUUID } from 'node:crypto';
import { mkdirSync, realpathSync } from 'node:fs';
import { mkdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const packageRoot = fileURLToPath(new URL('../', import.meta.url));
const configuredRoot = resolve(process.env.MEONG_WORKSPACE || packageRoot);
mkdirSync(configuredRoot, { recursive: true });
export const workspaceRoot = realpathSync(configuredRoot);
export const slugPattern = /^[a-z0-9][a-z0-9-]{0,63}$/;
export const idPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

export function slug(value: string): string {
  if (!slugPattern.test(value)) throw new Error('Use a name of 1–64 lowercase letters, digits or hyphens.');
  return value;
}

export function id(value: string): string {
  if (!idPattern.test(value)) throw new Error('Expected an ID returned by this server.');
  return value;
}

function contained(root: string, item: string): string {
  const part = relative(root, item);
  if (part === '..' || part.startsWith(`..${sep}`) || isAbsolute(part)) {
    throw new Error('The path must stay inside the workspace.');
  }
  return item;
}

export async function area(name: 'references' | 'projects' | 'runs'): Promise<string> {
  await mkdir(workspaceRoot, { recursive: true });
  const root = await realpath(workspaceRoot);
  const folder = resolve(root, name);
  await mkdir(folder, { recursive: true });
  return contained(root, await realpath(folder));
}

export async function within(folder: string, path: string): Promise<string> {
  return contained(folder, await realpath(contained(folder, resolve(folder, path))));
}

export async function referencePath(path: string): Promise<string> {
  const folder = await area('references');
  if (isAbsolute(path) || !/^references[\\/]/.test(path)) {
    throw new Error('Copy your MP4, MOV or WebM to references/ and pass a references/… path.');
  }
  const file = await within(folder, path.replace(/^references[\\/]/, ''));
  if (!/\.(mp4|mov|webm|mkv)$/i.test(file) || !(await stat(file)).isFile()) {
    throw new Error('The reference must be a local video file.');
  }
  return file;
}

export async function projectPath(name: string): Promise<string> {
  const directory = await within(await area('projects'), slug(name));
  await within(directory, 'index.html');
  return directory;
}

export function display(path: string): string {
  return relative(workspaceRoot, path).split(sep).join('/');
}

export async function jsonFile<T>(path: string): Promise<T> {
  return JSON.parse(await readFile(path, 'utf8')) as T;
}

export async function saveJson(path: string, value: unknown): Promise<void> {
  const temporary = resolve(dirname(path), `.write-${randomUUID()}`);
  try {
    await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx' });
    await rename(temporary, path);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}
