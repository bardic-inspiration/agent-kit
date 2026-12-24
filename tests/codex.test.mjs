// Real discovery, in an empty home. No authentication, model turns or changes to hook trust.
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { it } from 'node:test';
import { KIT, repo, tempFolder, write } from './helpers.mjs';

const plugin = 'agent-kit@agent-kit';

async function discover(cwd, env) {
  const child = spawn('codex', ['app-server'], { cwd, env, timeout: 15000 });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  let errors = '';
  child.stderr.on('data', (chunk) => { errors = (errors + chunk).slice(-1000); });
  const send = (message) => child.stdin.write(JSON.stringify(message) + '\n');
  async function request(id, method, params) {
    send({ id, method, params });
    while (true) {
      const { done, value } = await lines.next();
      if (done) throw new Error(`No reply to ${method}: ${errors}`);
      const reply = JSON.parse(value);
      if (reply.id !== id) continue;
      if (reply.error) throw new Error(reply.error.message);
      return reply.result;
    }
  }
  try {
    await request(1, 'initialize', { clientInfo: { name: 'agent-kit', version: '1' } });
    send({ method: 'initialized' });
    const skills = await request(2, 'skills/list', { cwds: [cwd], forceReload: true });
    const hooks = await request(3, 'hooks/list', { cwds: [cwd] });
    return { skills: skills.data[0].skills, hooks: hooks.data[0].hooks.filter((h) => h.pluginId === plugin) };
  } finally {
    child.stdin.end();
    child.kill();
  }
}

it('Codex installs, discovers, refreshes and removes the plugin alongside a project skill', async (t) => {
  const home = tempFolder(t);
  const env = { PATH: process.env.PATH, HOME: home, USERPROFILE: home, CODEX_HOME: join(home, '.codex') };
  mkdirSync(env.CODEX_HOME);
  const source = join(home, 'kit source');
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
  for (const item of ['.claude-plugin', 'agents', 'docs', 'hooks', 'scripts', 'skills']) {
    cpSync(join(KIT, item), join(source, item), { recursive: true });
  }
  run('marketplace', 'add', source);
  run('add', plugin);
  const { skills, hooks } = await discover(cwd, env);
  const kit = skills.filter((skill) => skill.pluginId === plugin && skill.enabled);
  assert.deepEqual(kit.map((s) => s.name).sort(), readdirSync(join(KIT, 'skills')).sort().map((name) => 'agent-kit:' + name));
  assert.ok(skills.some((s) => s.name === 'check' && s.enabled && s.description === 'Project checks'));
  const folder = dirname(kit.find((s) => s.name === 'agent-kit:next-subissue').path);
  assert.ok(folder.startsWith(join(env.CODEX_HOME, 'plugins')));
  assert.match(execFileSync(process.execPath, [join(folder, 'scripts/kit.mjs'), 'policy'], options), /target-policy/);
  assert.deepEqual(hooks.map((h) => h.eventName).sort(), ['postToolUse', 'sessionStart', 'sessionStart', 'stop']);
  for (const hook of hooks) {
    assert.equal(hook.trustStatus, 'untrusted');
    const path = /"(.+)"/.exec(hook.command)[1];
    assert.ok(path.startsWith(env.CODEX_HOME) && existsSync(path), hook.command);
  }

  const path = 'skills/check/SKILL.md';
  write(source, { [path]: readFileSync(join(source, path), 'utf8').replace(/^description:.+$/m, 'description: Refreshed check') });
  run('add', plugin);
  const refreshed = await discover(cwd, env);
  assert.equal(refreshed.skills.find((s) => s.name === 'agent-kit:check').description, 'Refreshed check');
  run('remove', plugin);
  const removed = await discover(cwd, env);
  assert.equal(removed.skills.some((s) => s.name.startsWith('agent-kit:')), false);
  assert.equal(removed.hooks.length, 0);
  assert.equal(existsSync(folder), false);
  run('marketplace', 'remove', 'agent-kit');
});
