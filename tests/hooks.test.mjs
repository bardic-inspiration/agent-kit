import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { repo, runHook, tempFolder, write } from './helpers.mjs';

const POLICY = '.agents/kit.json';

it('every hook does nothing in a repo without a policy file, and outside a repo', (t) => {
  const { cwd } = repo(t);
  for (const hook of ['session-start', 'budget', 'quick-checks']) {
    for (const folder of [cwd, tempFolder(t)]) {
      const { stdout, stderr, status } = runHook(hook, { cwd: folder, session_id: 'x', transcript_path: '/none' }, { CLAUDE_CODE_REMOTE: 'true' });
      assert.deepEqual([stdout, stderr, status], ['', '', 0], hook);
    }
  }
});

it('a broken policy file is reported without stopping the session', (t) => {
  const { cwd } = repo(t, { [POLICY]: '{ nope' });
  const { stdout, stderr, status } = runHook('quick-checks', { cwd });
  assert.equal(stdout, '');
  assert.match(stderr, /not valid JSON/);
  assert.equal(status, 0);
});

describe('session start', () => {
  const setup = { [POLICY]: { setup: `node -e "require('fs').writeFileSync('installed.txt','')"` } };

  it('runs the setup in a cloud session only', (t) => {
    const { cwd } = repo(t, setup);
    runHook('session-start', { cwd });
    assert.equal(existsSync(join(cwd, 'installed.txt')), false);
    runHook('session-start', { cwd }, { CLAUDE_CODE_REMOTE: 'true' });
    assert.equal(existsSync(join(cwd, 'installed.txt')), true);
  });
  it('says when setup failed', (t) => {
    const { cwd } = repo(t, { [POLICY]: { setup: 'node -e "console.log(\'no network\');process.exit(1)"' } });
    assert.match(runHook('session-start', { cwd }, { CLAUDE_CODE_REMOTE: 'true' }).stdout, /Setup failed[\s\S]*no network/);
  });
  it('warns on the default branch and on a stale one, and is quiet on a fresh one', (t) => {
    const { cwd, git, commit } = repo(t, { [POLICY]: {} });
    assert.match(runHook('session-start', { cwd }).stdout, /This checkout is on main\. Work here normally starts on a branch/);
    git('switch', '-q', '-c', 'feat/fresh');
    assert.equal(runHook('session-start', { cwd }).stdout, '');
    git('switch', '-q', 'main');
    commit('more', { 'b.txt': 'x' });
    git('push', '-q', 'origin', 'main');
    git('switch', '-q', 'feat/fresh');
    assert.match(runHook('session-start', { cwd }).stdout, /feat\/fresh is 1 commits behind origin\/main and has no commits of its own/);
  });
});

describe('the context budget', () => {
  function session(t, { prompt = 'kit-role: worker\n\nBuild it.', tokens, ...event }) {
    const { cwd } = repo(t, { [POLICY]: { budget: 1000 } });
    const transcript = join(tempFolder(t), 'transcript.jsonl');
    const id = randomUUID();
    t.after(() => rmSync(join(tmpdir(), `kit-budget-${id}`), { force: true }));
    const at = (count) => {
      const usage = { input_tokens: 1, cache_creation_input_tokens: 9, cache_read_input_tokens: count - 20, output_tokens: 10 };
      const lines = [{ type: 'attachment' }, { type: 'user', message: { content: prompt } }, { type: 'assistant', message: { usage } }, { type: 'assistant', isSidechain: true, message: { usage: { input_tokens: 9e6 } } }];
      write(join(transcript, '..'), { 'transcript.jsonl': lines.map((line) => JSON.stringify(line)).join('\n') });
      return runHook('budget', { cwd, session_id: id, transcript_path: transcript, ...event }).stdout;
    };
    return tokens ? at(tokens) : at;
  }

  it('tells a worker past its budget to hand over, once per 25k tokens', (t) => {
    const at = session(t, {});
    assert.equal(at(999), '');
    const { hookEventName, additionalContext } = JSON.parse(at(2000)).hookSpecificOutput;
    assert.equal(hookEventName, 'PostToolUse');
    assert.match(additionalContext, /2k tokens .* budget of 1k\. Hand over now/);
    assert.equal(at(3000), '');
    assert.notEqual(at(27_001), '');
  });
  it('covers reviewers', (t) => assert.notEqual(session(t, { prompt: 'kit-role: review\nGo', tokens: 2000 }), ''));
  it('leaves other sessions alone', (t) => assert.equal(session(t, { prompt: 'Fix the header', tokens: 2000 }), ''));
  it('leaves subagents alone', (t) => assert.equal(session(t, { tokens: 2000, agent_id: 'a1' }), ''));
});

describe('quick checks', () => {
  const failing = { [POLICY]: { quickChecks: 'node check.js' }, 'check.js': "if (require('fs').readFileSync('a.js','utf8').includes('bug')) { console.log('found a bug'); process.exit(1) }", 'a.js': 'fine' };

  it('send the session back when changed work fails, and let it stop when it passes', (t) => {
    const { cwd } = repo(t, failing);
    const stop = (event = {}) => runHook('quick-checks', { cwd, ...event }).stdout;
    write(cwd, { 'a.js': 'bug' });
    const { decision, reason } = JSON.parse(stop());
    assert.equal(decision, 'block');
    assert.match(reason, /`node check.js` fails[\s\S]*found a bug/);
    assert.equal(stop({ stop_hook_active: true }), '');
    write(cwd, { 'a.js': 'fixed' });
    assert.equal(stop(), '');
  });
  it('run once for the same work, and again when it changes', (t) => {
    const { cwd } = repo(t, { ...failing, 'check.js': "require('fs').appendFileSync('.git/runs','x')" });
    const stop = () => runHook('quick-checks', { cwd });
    stop();
    assert.equal(existsSync(join(cwd, '.git/runs')), false, 'nothing has changed yet');
    write(cwd, { 'new.js': '1' });
    stop();
    stop();
    write(cwd, { 'new.js': '2' });
    stop();
    assert.equal(readFileSync(join(cwd, '.git/runs'), 'utf8'), 'xx');
  });
});
