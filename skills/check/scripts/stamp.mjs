// Resolve the script itself, even when launched in a logically linked working directory.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export function stampOf(root) {
  const resolved = realpathSync(root);
  const files = ['.claude-plugin/plugin.json', '.antigravity-plugin/plugin.json', 'hooks.json'].filter((path) => existsSync(join(resolved, path)));
  function collect(dir) {
    for (const entry of readdirSync(join(resolved, dir), { withFileTypes: true })) {
      const path = dir + '/' + entry.name;
      if (entry.isDirectory()) collect(path);
      if (entry.isFile() && entry.name !== '.DS_Store') files.push(path);
    }
  }
  for (const dir of ['agents', 'hooks', 'scripts', 'skills']) {
    if (existsSync(join(resolved, dir))) collect(dir);
  }
  const hash = createHash('sha256');
  for (const path of files.sort()) {
    hash.update(path + '\n').update(readFileSync(join(resolved, path), 'utf8').replaceAll('\r', ''));
  }
  return hash.digest('hex').slice(0, 8);
}

const samePath = (a, b) => {
  const left = realpathSync.native(a);
  const right = realpathSync.native(b);
  return process.platform === 'win32' ? left.toLowerCase() === right.toLowerCase() : left === right;
};
const isMain = Boolean(process.argv[1]) && existsSync(process.argv[1]) && samePath(fileURLToPath(import.meta.url), process.argv[1]);

if (isMain) {
  const args = process.argv.slice(2);
  const antigravity = args.includes('--antigravity');
  const rootArg = args.find((arg) => arg !== '--antigravity');
  const packedStamp = resolve(import.meta.dirname, '../_kit/stamp.txt');
  const hasPlugin = existsSync(resolve(import.meta.dirname, '../../../.claude-plugin/plugin.json'));
  const hex = !rootArg && !hasPlugin && existsSync(packedStamp)
    ? readFileSync(packedStamp, 'utf8').trim()
    : stampOf(rootArg ?? resolve(import.meta.dirname, '../../..'));
  const message = 'agent-kit loaded, stamp ' + hex;
  console.log(antigravity ? JSON.stringify({ injectSteps: [{ systemMessage: { systemMessage: message } }] }) : message);
}
