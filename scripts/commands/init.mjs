import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gitIn } from '../lib/shell.mjs';

const KIT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const TEMPLATE = existsSync(join(KIT, 'skills/adopt/template')) ? join(KIT, 'skills/adopt/template') : join(KIT, '../template');

const filesIn = (folder) => readdirSync(folder, { recursive: true }).filter((path) => statSync(join(folder, path)).isFile()).map((path) => path.replaceAll('\\', '/'));

/** Template files are stored under names no agent or tool loads: `dot-github/` for `.github/`, and a `.tmpl` ending. */
const destination = (path) => path.replace(/(^|\/)dot-/g, '$1.').replace(/\.tmpl$/, '');

/** Adds the kit's starting files to this repo, leaving every file that is already there as it is. */
export function init({ cwd }) {
  const root = gitIn(cwd)('rev-parse', '--show-toplevel');
  const kept = [];
  for (const path of filesIn(TEMPLATE)) {
    const target = destination(path);
    if (existsSync(join(root, target))) {
      kept.push(target);
      continue;
    }
    mkdirSync(dirname(join(root, target)), { recursive: true });
    cpSync(join(TEMPLATE, path), join(root, target));
    console.log(`added    ${target}`);
  }
  for (const target of kept) console.log(`kept     ${target} (compare with ${relative(root, TEMPLATE) || TEMPLATE})`);

  const shared = existsSync(join(KIT, 'skills'))
    ? readdirSync(join(KIT, 'skills'))
    : existsSync(join(KIT, 'skills.json'))
      ? JSON.parse(readFileSync(join(KIT, 'skills.json'), 'utf8'))
      : [];
  for (const folder of ['.agents/skills', '.claude/skills']) {
    if (!existsSync(join(root, folder))) continue;
    for (const skill of readdirSync(join(root, folder)).filter((name) => shared.includes(name))) console.log(`own copy ${folder}/${skill} (the kit has this skill)`);
  }
  for (const target of filesIn(TEMPLATE).map(destination)) {
    const slots = existsSync(join(root, target)) ? [...new Set(readFileSync(join(root, target), 'utf8').match(/\{\{[A-Z_]+\}\}/g))] : [];
    if (slots.length > 0) console.log(`to fill  ${target}: ${slots.join(', ')}`);
  }
}
