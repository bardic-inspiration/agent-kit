// Standalone skill packing and fallback resolution for Antigravity Remote Agents and hosted tools.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { pack } from '../scripts/commands/pack.mjs';
import { stampOf } from '../skills/check/scripts/stamp.mjs';
import { KIT, printed, repo, tempFolder } from './helpers.mjs';

const MAX_FILES = 100;
const MAX_BYTES = 2 * 1024 * 1024;

function countTree(folder) {
  let files = 0;
  let bytes = 0;
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) {
      const sub = countTree(path);
      files += sub.files;
      bytes += sub.bytes;
    } else if (entry.isFile()) {
      files += 1;
      bytes += statSync(path).size;
    }
  }
  return { files, bytes };
}

describe('kit pack', () => {
  it('requires a target folder and packs every skill within Antigravity upload limits', (t) => {
    const missing = printed(() => pack({ cwd: KIT, args: [] }));
    assert.equal(missing.error?.exitCode, 2);
    const inside = printed(() => pack({ cwd: KIT, args: ['skills'] }));
    assert.equal(inside.error?.exitCode, 2);
    assert.match(inside.error?.message ?? '', /outside the agent-kit repository/);

    const outDir = tempFolder(t);
    const { text, error } = printed(() => pack({ cwd: KIT, args: [outDir] }));
    assert.equal(error, undefined);

    const skills = readdirSync(join(KIT, 'skills')).sort();
    for (const name of skills) {
      const packed = join(outDir, name);
      assert.ok(existsSync(join(packed, 'SKILL.md')), `${name} has SKILL.md`);
      assert.equal(existsSync(join(packed, '_kit/scripts/hooks')), false, `${name} excludes scripts/hooks`);
      const { files, bytes } = countTree(packed);
      assert.ok(files <= MAX_FILES, `${name} has ${files} files (> ${MAX_FILES})`);
      assert.ok(bytes <= MAX_BYTES, `${name} is ${bytes} bytes (> ${MAX_BYTES})`);
      assert.match(text, new RegExp(`^packed ${name} \\(${files} files, \\d+\\.\\d+ KB\\)$`, 'm'));
    }
    assert.equal(JSON.parse(readFileSync(join(outDir, 'adopt/_kit/skills.json'), 'utf8')).length, skills.length);
    assert.equal(readFileSync(join(outDir, 'check/_kit/stamp.txt'), 'utf8').trim(), stampOf(KIT));
  });

  it('runs packed next-subissue and adopt skills independently in another repository', (t) => {
    const outDir = tempFolder(t);
    printed(() => pack({ cwd: KIT, args: [outDir] }));

    const { cwd } = repo(t, { '.agents/kit.json': { checks: 'npm test' }, '.claude/skills/ask-me/SKILL.md': 'x' });
    const policyOut = execFileSync(process.execPath, [join(outDir, 'next-subissue/scripts/kit.mjs'), 'policy'], { cwd, encoding: 'utf8' });
    assert.match(policyOut, /step/);

    const initOut = execFileSync(process.execPath, [join(outDir, 'adopt/scripts/kit.mjs'), 'init'], { cwd, encoding: 'utf8' });
    assert.ok(existsSync(join(cwd, 'CLAUDE.md')));
    assert.ok(existsSync(join(cwd, '.github/workflows/ci.yml')));
    assert.match(initOut, /own copy \.claude\/skills\/ask-me/);
  });

  it('runs packed check stamp.mjs matching the source repo and supports explicit root args', (t) => {
    const outDir = tempFolder(t);
    printed(() => pack({ cwd: KIT, args: [outDir] }));

    const sourceStamp = execFileSync(process.execPath, [join(KIT, 'skills/check/scripts/stamp.mjs')], { encoding: 'utf8' }).trim();
    const packedStamp = execFileSync(process.execPath, [join(outDir, 'check/scripts/stamp.mjs')], { encoding: 'utf8' }).trim();
    assert.equal(packedStamp, sourceStamp);

    const antigravityOut = JSON.parse(execFileSync(process.execPath, [join(outDir, 'check/scripts/stamp.mjs'), '--antigravity'], { encoding: 'utf8' }));
    assert.deepEqual(antigravityOut, { injectSteps: [{ systemMessage: { systemMessage: sourceStamp } }] });

    const cloneStamp = execFileSync(process.execPath, [join(outDir, 'check/scripts/stamp.mjs'), KIT], { encoding: 'utf8' }).trim();
    assert.equal(cloneStamp, sourceStamp);
  });

  it('resolves AGENT_KIT_DIR when unpacked outside the repo and fails clearly when unset', (t) => {
    const isolated = tempFolder(t);
    mkdirSync(join(isolated, 'next-subissue/scripts'), { recursive: true });
    cpSync(join(KIT, 'skills/next-subissue/scripts/kit.mjs'), join(isolated, 'next-subissue/scripts/kit.mjs'));
    const wrapper = join(isolated, 'next-subissue/scripts/kit.mjs');

    const fail = spawnSync(process.execPath, [wrapper, '--help'], { encoding: 'utf8', env: { ...process.env, AGENT_KIT_DIR: '' } });
    assert.notEqual(fail.status, 0);
    assert.match(fail.stderr, /agent-kit: scripts\/kit\.mjs not found/);
    assert.match(fail.stderr, /AGENT_KIT_DIR/);

    const pass = spawnSync(process.execPath, [wrapper, '--help'], { encoding: 'utf8', env: { ...process.env, AGENT_KIT_DIR: KIT } });
    assert.equal(pass.status, 0, pass.stderr);
    assert.match(pass.stdout, /Usage: kit/);
  });
});
