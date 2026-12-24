// Resolve the script itself, even when launched in a logically linked working directory.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = realpathSync(process.argv[2] ?? resolve(import.meta.dirname, '../../..'));
const files = ['.claude-plugin/plugin.json'];
function collect(dir) {
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    const path = dir + '/' + entry.name;
    if (entry.isDirectory()) collect(path);
    if (entry.isFile() && entry.name !== '.DS_Store') files.push(path);
  }
}
for (const dir of ['agents', 'hooks', 'scripts', 'skills']) collect(dir);
const hash = createHash('sha256');
for (const path of files.sort()) {
  hash.update(path + '\n').update(readFileSync(join(root, path), 'utf8').replaceAll('\r', ''));
}
console.log('agent-kit loaded, stamp ' + hash.digest('hex').slice(0, 8));
