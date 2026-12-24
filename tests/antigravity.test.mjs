// Antigravity plugin layout, hooks contract, and native CLI validation when installed.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { KIT, repo } from './helpers.mjs';

const readJson = (path) => JSON.parse(readFileSync(join(KIT, path), 'utf8'));

describe('Antigravity plugin', () => {
  it('declares a valid manifest and flat root hooks.json whose commands run cleanly', (t) => {
    const manifest = readJson('.antigravity-plugin/plugin.json');
    assert.equal(manifest.name, 'agent-kit');
    assert.equal(typeof manifest.displayName, 'string');
    assert.equal('version' in manifest, false);

    const hooks = readJson('hooks.json');
    const group = hooks['agent-kit'];
    assert.ok(group && typeof group === 'object');
    assert.deepEqual(Object.keys(group).sort(), ['PreInvocation', 'SessionStart', 'Stop']);

    for (const eventName of ['SessionStart', 'PreInvocation', 'Stop']) {
      assert.ok(Array.isArray(group[eventName]) && group[eventName].length > 0);
      for (const handler of group[eventName]) {
        assert.equal(handler.type, 'command');
        assert.equal(typeof handler.command, 'string');
        assert.equal('matcher' in handler, false);
        assert.equal('hooks' in handler, false);
      }
    }

    const runNodeCommand = (command, options = {}) => {
      const parts = command.trim().split(/\s+/);
      assert.equal(parts[0], 'node', `expected node command: ${command}`);
      assert.ok(parts[1]?.startsWith('./'), `expected relative plugin path: ${command}`);
      return spawnSync(process.execPath, parts.slice(1), { cwd: KIT, encoding: 'utf8', ...options });
    };

    // Stamp command runs from plugin root and emits Antigravity injectSteps JSON.
    const stampRes = runNodeCommand(group.SessionStart[0].command);
    assert.equal(stampRes.status, 0, stampRes.stderr);
    const stampJson = JSON.parse(stampRes.stdout);
    assert.match(stampJson.injectSteps[0].systemMessage.systemMessage, /^agent-kit loaded, stamp [a-f0-9]{8}$/);

    // Hook commands exit 0 with no stdout on repos without .agents/kit.json.
    const { cwd } = repo(t);
    for (const [eventName, handler] of [
      ['SessionStart', group.SessionStart[1]],
      ['PreInvocation', group.PreInvocation[0]],
      ['Stop', group.Stop[0]],
    ]) {
      const payload = JSON.stringify({ hookEventName: eventName, conversationId: 'conv-1', cwd });
      const res = runNodeCommand(handler.command, { input: payload });
      assert.deepEqual([res.stdout, res.stderr, res.status], ['', '', 0], `${eventName}: ${handler.command}`);
    }

    assert.ok(existsSync(join(KIT, 'agents/reader.md')));
    assert.ok(existsSync(join(KIT, 'agents/ci-triage.md')));
    assert.ok(existsSync(join(KIT, 'agents/claude/reader.md')));
    assert.ok(existsSync(join(KIT, 'agents/claude/ci-triage.md')));

    const skillsConfig = readJson('.agents/skills.json');
    assert.ok(Array.isArray(skillsConfig.entries) && skillsConfig.entries.some((entry) => entry?.path === 'skills'));
    for (const entry of skillsConfig.entries) assert.ok(existsSync(join(KIT, entry.path)), entry.path);
  });

  it('passes native agy plugin validate when Antigravity CLI is installed', (t) => {
    const opts = { cwd: KIT, encoding: 'utf8', timeout: 15000, stdio: 'pipe', shell: process.platform === 'win32' };
    const version = spawnSync('agy', ['--version'], opts);
    if (version.error?.code === 'ENOENT' || (process.platform === 'win32' && version.status !== 0 && /not recognized|cannot find/i.test(version.stderr ?? ''))) {
      return t.skip('Install Antigravity CLI (agy) to test native plugin validation');
    }
    assert.equal(version.status, 0, version.stderr);
    const validate = spawnSync('agy', ['plugin', 'validate', '.'], opts);
    assert.equal(validate.status, 0, validate.stderr || validate.stdout);
  });
});
