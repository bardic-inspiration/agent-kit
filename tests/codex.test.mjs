// Real discovery, in an empty home. No authentication, model turns or changes to hook trust.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { discover } from '../skills/check/scripts/codex.mjs';
import { pathToFileURL } from 'node:url';
import { it } from 'node:test';
import { KIT, repo, tempFolder, write } from './helpers.mjs';

const plugin = 'agent-kit@agent-kit';

for (const mode of ['local', 'git']) {
  it(`Codex installs, discovers, refreshes and removes a ${mode} plugin alongside a project skill`, (t) => exercise(t, mode));
}

async function exercise(t, mode) {
  const home = tempFolder(t);
  const env = { PATH: process.env.PATH, HOME: home, USERPROFILE: home, CODEX_HOME: join(home, '.codex') };
  mkdirSync(env.CODEX_HOME);

  const { cwd } = repo(t, {
    '.agents/kit.json': { checks: ['echo target-policy'] },
    '.agents/skills/check/SKILL.md': '---\nname: check\ndescription: Project checks\n---\nLocal check.',
  });
  const options = { cwd, env, encoding: 'utf8', timeout: 15000, stdio: 'pipe' };
  const version = spawnSync('codex', ['--version'], options);
  if (version.error?.code === 'ENOENT') return t.skip('Install Codex CLI to test plugin discovery');
  assert.equal(version.status, 0, version.stderr);
  t.diagnostic(version.stdout.trim());
  const run = (...args) => execFileSync('codex', ['plugin', ...args], options);
  const market = repo(t);
  const source = market.cwd;
  for (const item of ['.claude-plugin', '.antigravity-plugin', 'agents', 'docs', 'hooks', 'hooks.json', 'scripts', 'skills']) {
    cpSync(join(KIT, item), join(source, item), { recursive: true });
  }
  if (mode === 'git') {
    // Exercise Git snapshots without a network connection or a real remote.
    const url = 'https://example.invalid/test/agent-kit.git';
    env.GIT_CONFIG_COUNT = '1';
    env.GIT_CONFIG_KEY_0 = `url.${pathToFileURL(source)}.insteadOf`;
    env.GIT_CONFIG_VALUE_0 = url;
    market.commit('install', {});
    run('marketplace', 'add', url);
  } else {
    run('marketplace', 'add', source);
  }
  run('add', plugin);
  const { skills, hooks } = await discover(cwd, env);
  const kit = skills.filter((skill) => skill.pluginId === plugin && skill.enabled);
  assert.deepEqual(kit.map((s) => s.name).sort(), readdirSync(join(KIT, 'skills')).sort().map((name) => 'agent-kit:' + name));
  assert.ok(skills.some((s) => s.name === 'check' && s.enabled && s.description === 'Project checks'));
  const folder = dirname(kit.find((s) => s.name === 'agent-kit:next-subissue').path);
  assert.ok(folder.startsWith(join(env.CODEX_HOME, 'plugins')));
  assert.match(execFileSync(process.execPath, [join(folder, 'scripts/kit.mjs'), 'policy'], options), /target-policy/);
  const stamp = (root) => execFileSync(process.execPath, [join(root, 'skills/check/scripts/stamp.mjs')], options);
  assert.equal(stamp(join(folder, '../..')), stamp(KIT));
  assert.deepEqual(hooks.map((h) => h.eventName).sort(), ['postToolUse', 'preToolUse', 'sessionStart', 'sessionStart', 'stop']);
  for (const hook of hooks) {
    assert.equal(hook.trustStatus, 'untrusted');
    const path = /"(.+)"/.exec(hook.command)[1];
    assert.ok(path.startsWith(env.CODEX_HOME) && existsSync(path), hook.command);
  }

  const path = 'skills/check/SKILL.md';
  write(source, { [path]: readFileSync(join(source, path), 'utf8').replace(/^description:.+$/m, 'description: Refreshed check') });
  if (mode === 'git') {
    market.commit('refresh', {});
    run('marketplace', 'upgrade', 'agent-kit');
  }
  run('add', plugin);
  const refreshed = await discover(cwd, env);
  assert.equal(refreshed.skills.find((s) => s.name === 'agent-kit:check').description, 'Refreshed check');
  run('remove', plugin);
  const removed = await discover(cwd, env);
  assert.equal(removed.skills.some((s) => s.name.startsWith('agent-kit:')), false);
  assert.equal(removed.hooks.length, 0);
  assert.equal(existsSync(folder), false);
  run('marketplace', 'remove', 'agent-kit');
}
