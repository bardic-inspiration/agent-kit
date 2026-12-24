// Runs the kit's command line from this skill's folder, wherever a platform installed, packed or linked it.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const target = [
  resolve(import.meta.dirname, '../../../scripts/kit.mjs'),
  resolve(import.meta.dirname, '../_kit/scripts/kit.mjs'),
  process.env.AGENT_KIT_DIR ? resolve(process.env.AGENT_KIT_DIR, 'scripts/kit.mjs') : null,
].find((path) => path && existsSync(path));

if (target) {
  await import(pathToFileURL(target).href);
} else {
  console.error('agent-kit: scripts/kit.mjs not found. Install the full plugin, attach bardic-inspiration/agent-kit, pack the skill with `kit pack`, or set AGENT_KIT_DIR.');
  process.exitCode = 1;
}
