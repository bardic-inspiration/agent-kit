import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { KitError } from '../lib/errors.mjs';

const KIT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const MAX_FILES = 100;
const MAX_BYTES = 2 * 1024 * 1024;

function measure(folder) {
  let files = 0;
  let bytes = 0;
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) {
      const sub = measure(path);
      files += sub.files;
      bytes += sub.bytes;
    } else if (entry.isFile()) {
      files += 1;
      bytes += statSync(path).size;
    }
  }
  return { files, bytes };
}

/** Packs each skill as a self-contained folder for upload to hosted tools or Antigravity Remote Agents. */
export function pack({ cwd, args }) {
  if (!args[0]?.trim()) throw new KitError('Usage: kit pack <folder>', 2);
  if (!existsSync(join(KIT, 'skills'))) throw new KitError('kit pack must be run from an agent-kit checkout.');

  const outDir = resolve(cwd, args[0]);
  const kitRoot = resolve(KIT);
  const rel = relative(kitRoot, outDir);
  if (rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))) {
    throw new KitError('Choose an output folder outside the agent-kit repository.', 2);
  }
  mkdirSync(outDir, { recursive: true });

  const skillNames = readdirSync(join(KIT, 'skills'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  const hooksDir = join(KIT, 'scripts/hooks');

  let currentStamp = null;
  const getStamp = () => {
    if (currentStamp) return currentStamp;
    const out = execFileSync(process.execPath, [join(KIT, 'skills/check/scripts/stamp.mjs')], { encoding: 'utf8' }).trim();
    const match = /^agent-kit loaded, stamp ([a-f0-9]{8})$/.exec(out);
    if (!match) throw new KitError(`Unexpected stamp output: ${out}`);
    currentStamp = match[1];
    return currentStamp;
  };

  for (const name of skillNames) {
    const srcSkill = join(KIT, 'skills', name);
    const destSkill = join(outDir, name);
    rmSync(destSkill, { recursive: true, force: true });
    mkdirSync(destSkill, { recursive: true });

    for (const entry of ['SKILL.md', 'references', 'scripts', 'template']) {
      const src = join(srcSkill, entry);
      if (existsSync(src)) {
        cpSync(src, join(destSkill, entry), {
          recursive: true,
          filter: (path) => basename(path) !== '.DS_Store',
        });
      }
    }

    if (existsSync(join(srcSkill, 'scripts/kit.mjs'))) {
      cpSync(join(KIT, 'scripts'), join(destSkill, '_kit/scripts'), {
        recursive: true,
        filter: (path) => path !== hooksDir && !path.startsWith(hooksDir + sep) && basename(path) !== '.DS_Store',
      });
    }

    if (name === 'adopt') {
      mkdirSync(join(destSkill, '_kit'), { recursive: true });
      writeFileSync(join(destSkill, '_kit/skills.json'), JSON.stringify(skillNames, null, 2) + '\n');
    }

    if (name === 'check') {
      mkdirSync(join(destSkill, '_kit'), { recursive: true });
      writeFileSync(join(destSkill, '_kit/stamp.txt'), getStamp() + '\n');
    }

    const { files, bytes } = measure(destSkill);
    if (files > MAX_FILES || bytes > MAX_BYTES) {
      throw new KitError(`Packed skill "${name}" exceeds upload limits (${files} files, ${(bytes / 1024).toFixed(1)} KB; limit ${MAX_FILES} files, ${MAX_BYTES / 1024} KB).`);
    }
    console.log(`packed ${name} (${files} files, ${(bytes / 1024).toFixed(1)} KB)`);
  }
}
