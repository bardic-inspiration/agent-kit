import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { KIT, repo, runHook, tempFolder, write } from './helpers.mjs';

const POLICY = '.agents/kit.json';

it('every hook does nothing in a repo without a policy file, and outside a repo', (t) => {
  const { cwd } = repo(t);
  for (const hook of ['session-start', 'budget', 'quick-checks', 'read-only', 'own-session']) {
    for (const folder of [cwd, tempFolder(t)]) {
      const { stdout, stderr, status } = runHook(hook, { cwd: folder, session_id: 'x', transcript_path: '/none', tool_input: { command: 'git push' } }, { CLAUDE_CODE_REMOTE: 'true' });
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
    const { cwd } = repo(t, { [POLICY]: { budget: 1000, orchestratorBudget: 500 } });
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
  it('knows a reviewer by any word for one', (t) => {
    for (const role of ['reviewer', 'review-build', 'Reviewer']) assert.match(session(t, { prompt: `kit-role: ${role}\nGo`, tokens: 2000 }), /Hand over now\. Change nothing/, role);
  });
  it('counts an unknown role as a worker, and says so once', (t) => {
    const at = session(t, { prompt: 'kit-role: fixer\nGo' });
    assert.match(at(10), /doesn't know the role \\"fixer\\".*as a worker/);
    assert.equal(at(10), '');
    assert.match(at(2000), /Hand over now\. If your PR waits/);
  });
  it('knows an orchestrator by its command or its role, and gives it a budget of its own', (t) => {
    const advance = (command, tokens = 600, prompt = 'Run sentinel on #182') => session(t, { prompt, tokens, tool_input: { command } });
    for (const command of ['node /kit/skills/sentinel/scripts/kit.mjs advance 182', 'cd app && node "/a b/kit.mjs" advance "#182" --working 183', 'kit advance 182']) {
      assert.match(advance(command), /budget of 1k\. Hand over now\. Act on what `kit advance` printed.*`kit notes`/, command);
    }
    assert.doesNotMatch(advance('kit advance 182', 499), /Hand over/);
    assert.equal(advance('kit next 182'), '');
    assert.equal(advance('kit advance 182', 600, 'kit-role: worker\nTest it'), '', 'a worker is one, whatever it runs');
    assert.match(advance('ls', 600, 'kit-role: orchestrator\nGo on'), /`kit notes`/);
  });
  it('tells an orchestrator to stand on its own, once', (t) => {
    for (const start of [{ prompt: 'kit-role: orchestrator\nRun sentinel on #182' }, { prompt: '/agent-kit:sentinel #182', tool_input: { command: 'kit advance 182' } }]) {
      const at = session(t, start);
      assert.match(at(10), /report to the owner in this session.*If the owner started you, that is all.*detach_session`, call it once with session_id \\"self\\"/);
      assert.equal(at(10), '');
      assert.match(at(600), /Hand over now/);
    }
    assert.equal(session(t, { prompt: 'kit-role: worker\nBuild it', tokens: 10 }), '');
  });
  it('sends every handover to the issue, where the next session looks for it', (t) => {
    for (const role of ['worker', 'review']) {
      const notice = JSON.parse(session(t, { prompt: `kit-role: ${role}\nGo`, tokens: 2000 })).hookSpecificOutput.additionalContext;
      assert.match(notice, /comment on the issue you were given.*ending with the line "Status: handed over"/, role);
      assert.doesNotMatch(notice, /when authorized/, role);
    }
  });
  it('keeps a worker with a finished PR from handing it over, and asks the rest for every criterion', (t) => {
    const notice = (role) => JSON.parse(session(t, { prompt: `kit-role: ${role}\nGo`, tokens: 2000 })).hookSpecificOutput.additionalContext;
    assert.match(notice('worker'), /waits only for its checks or its merge.*without a handover.*each acceptance criterion as met, not met or not checked/);
    assert.doesNotMatch(notice('review'), /without a handover/);
  });
  it('says nothing before Claude Code has recorded any usage, and still speaks up later', (t) => {
    const { cwd } = repo(t, { [POLICY]: { budget: 1000 } });
    const event = { cwd, session_id: randomUUID(), transcript_path: join(tempFolder(t), 'transcript.jsonl') };
    const prompt = { type: 'user', message: { content: 'kit-role: worker\n\nBuild it.' } };
    const after = (...entries) => {
      write(join(event.transcript_path, '..'), { 'transcript.jsonl': [prompt, ...entries].map((entry) => JSON.stringify(entry)).join('\n') });
      return runHook('budget', event);
    };
    assert.deepEqual([after().stdout, after().stderr], ['', '']);
    assert.match(after({ type: 'assistant', message: { usage: { input_tokens: 2000 } } }).stdout, /Hand over now/);
  });
  it('leaves other sessions alone', (t) => assert.equal(session(t, { prompt: 'Fix the header', tokens: 2000 }), ''));
  it('leaves subagents alone', (t) => assert.equal(session(t, { tokens: 2000, agent_id: 'a1' }), ''));
});

describe('starting a session in the desktop app', () => {
  const start = (t, tool_input, { files = { [POLICY]: {} }, ...event } = {}) => runHook('own-session', { cwd: repo(t, files).cwd, session_id: randomUUID(), tool_name: 'mcp__ccd_session__start_session', tool_input, ...event }).stdout;

  it('tells whoever started an orchestrator to detach it', (t) => {
    for (const prompt of [
      'kit-role: orchestrator\n\nRun it.',
      'You are the orchestrator of the interior studies.\nGo.',
      '/agent-kit:sentinel #33',
      'You build plan #33.\n\nRun the `/agent-kit:sentinel` skill for it.',
    ]) assert.match(start(t, { prompt }), /detach_session` with that id/, prompt);
  });
  it('says nothing of any other session, or outside a repo with a policy', (t) => {
    assert.equal(start(t, { title: '#34', prompt: 'kit-role: worker\n\nBuild it. An orchestrator merges the PR.' }), '');
    for (const prompt of ['Fix the sentinel docs.', 'Review the orchestrator hook in PR #40.', 'Report to the orchestrator when done.', 'Fix what `/agent-kit:sentinel` says of handovers.', 'kit-role: review\n\nRun the sentinel tests.']) assert.equal(start(t, { title: 'Sentinel', prompt }), '', prompt);
    assert.equal(start(t, { proposal_id: 'task_1' }), '');
    assert.equal(start(t, { prompt: 'kit-role: orchestrator' }, { files: {} }), '');
    assert.equal(start(t, { prompt: 'kit-role: orchestrator' }, { agent_id: 'a1' }), '');
  });
});

describe('a review session', () => {
  function decide(t, prompt = 'kit-role: review\n\nReview it.') {
    const { cwd } = repo(t, { [POLICY]: {} });
    const transcript = join(tempFolder(t), 'transcript.jsonl');
    write(join(transcript, '..'), { 'transcript.jsonl': JSON.stringify({ type: 'user', message: { content: prompt } }) });
    return (command, event = {}) => {
      const { stdout, stderr } = runHook('read-only', { cwd, session_id: 'x', transcript_path: transcript, tool_name: 'Bash', tool_input: { command }, ...event });
      assert.equal(stderr, '');
      return stdout && JSON.parse(stdout).hookSpecificOutput;
    };
  }

  it('is refused a commit or a push, whatever its prompt allows', (t) => {
    const asked = decide(t, 'kit-role: reviewer\n\nMend a small fault on a branch of yours.');
    const { hookEventName, permissionDecision, permissionDecisionReason } = asked('git push');
    assert.deepEqual([hookEventName, permissionDecision], ['PreToolUse', 'deny']);
    assert.match(permissionDecisionReason, /`git push` is refused/);
    for (const command of ['git add -A && git commit -m "fix: it"', 'cd /tmp/x; git push -u origin HEAD', 'git -C "/a b" commit -qm x', 'git -c user.name=x --no-pager commit', 'GIT_EDITOR=true git commit --amend', 'if true; then git push; fi', 'git status\ngit push',
      'until git push; do sleep 5; done', 'if git push; then echo ok; fi', 'while ! git push; do :; done', '{ git push; }', 'timeout 60 git push', 'timeout -k 5 60s git push', 'env GIT_X=1 git commit', 'sudo git push', 'time git push',
      '/usr/bin/git push', 'git --git-dir /x/.git commit', 'git \\\n  push', 'out="$(git push 2>&1)"', "cat > r.md <<'END-OF-REPORT'\nfine\nEND-OF-REPORT\ngit push",
      'git -C "$(git rev-parse --show-toplevel)" push origin HEAD', 'git -C $(git rev-parse --show-toplevel) push', 'git -c user.name="$(git config user.name)" commit -m x', 'git -C "$ROOT"/sub commit -m x', 'echo "$(git push "origin" HEAD)"', 'echo `git push`', '(cd x && git push)', '"git" push', 'ls # look\ngit push', 'echo "it\'s" && git push']) {
      assert.ok(asked(command), command);
    }
    assert.ok(asked('git push', { agent_id: 'a1' }), 'nor may its subagents');
  });
  it('may read, and may write about commits and pushes', (t) => {
    const asked = decide(t);
    for (const command of ['git log --grep push', 'git stash push', 'git show commit', 'git commit-tree --help', 'grep -rn "git push" docs', "gh api x -f body='run\ngit push\nagain'", 'gh api x --input - <<EOF\nThe hook runs\ngit commit\nEOF', "cat > r.md <<'EOF'\ngit push\nEOF\nls", "cat > r.md <<'END-OF-REPORT'\ngit push\nEND-OF-REPORT\nls", 'gh api x -f body="$(cat <<\'EOF\'\ngit push\nEOF\n)"', 'echo git push', 'git diff --stat push', 'timeout 60 git fetch',
      "# Did the worker push it (git push) or not?\ngit log", "ls # don't\ngit status # git push", 'git push --help', 'git push --dry-run', 'echo "a; git push; b"', "echo 'it is $(git push)'", 'git log --format="%h $(git config user.name)"']) {
      assert.equal(asked(command), '', command);
    }
    assert.ok(asked("cat > r.md <<'EOF'\nfine\nEOF\ngit push"), 'after the quoted text');
  });
  it('is the only kind held to it', (t) => {
    for (const prompt of ['kit-role: worker\n\nBuild it.', 'Review this and push the fix.']) assert.equal(decide(t, prompt)('git push'), '');
  });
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

describe('Codex hook fixtures (simulated events)', () => {
  it('requires a setup signal and retries failures without repeating successful setup', (t) => {
    const { cwd } = repo(t, {
      [POLICY]: { setup: 'node setup.js' },
      'setup.js': "const fs = require('fs'); fs.appendFileSync('.git/runs','x'); if (!fs.existsSync('ready')) process.exit(1)",
    });
    const event = { hook_event_name: 'SessionStart', source: 'startup', session_id: randomUUID(), cwd };
    const start = (setup) => runHook('session-start', event, { AGENT_KIT_SETUP: setup });
    start('');
    start('ready');
    assert.equal(existsSync(join(cwd, '.git/runs')), false);
    assert.match(start('needed').stdout, /Setup failed/);
    write(cwd, { ready: '' });
    assert.doesNotMatch(start('needed').stdout, /Setup failed/);
    start('needed');
    assert.equal(readFileSync(join(cwd, '.git/runs'), 'utf8'), 'xx');
  });

  it('uses last-call usage, reserves handover space and leaves reviewers read-only', (t) => {
    const { cwd } = repo(t, { [POLICY]: {} });
    const event = { hook_event_name: 'PostToolUse', tool_name: 'Bash', session_id: randomUUID(), cwd, transcript_path: join(cwd, 'rollout.jsonl') };
    function at(total_tokens, message = 'kit-role: review\nInspect this branch') {
      const info = { model_context_window: 100000, total_token_usage: { total_tokens: 900000 }, last_token_usage: { total_tokens } };
      const entries = [{ type: 'session_meta' }, { type: 'event_msg', payload: { type: 'user_message', message } }, { type: 'event_msg', payload: { type: 'token_count', info } }];
      write(cwd, { 'rollout.jsonl': entries.map((entry) => JSON.stringify(entry)).join('\n') + '\n{' });
      return runHook('budget', event).stdout;
    }
    assert.equal(at(90000, 'Ordinary session'), '');
    assert.match(at(undefined), /usage unknown/);
    assert.equal(at(undefined), '');
    assert.equal(at(74000), '');
    const notice = at(75000);
    assert.match(notice, /Change nothing/);
    assert.doesNotMatch(notice, /commit|push/);
    assert.equal(at(76000), '');
    event.session_id = randomUUID();
    assert.match(at(80000, 'kit-role: worker'), /commit and push/);
  });

  it('blocks a failed stop once, accepts a fix and checks a later change', (t) => {
    const { cwd } = repo(t, { [POLICY]: { quickChecks: 'node test.js' } });
    const stop = (stop_hook_active) => runHook('quick-checks', { hook_event_name: 'Stop', session_id: 'worker', cwd, stop_hook_active }).stdout;
    write(cwd, { 'test.js': 'process.exit(1)' });
    assert.equal(JSON.parse(stop(false)).decision, 'block');
    assert.equal(stop(true), '');
    assert.equal(JSON.parse(stop()).decision, 'block');
    assert.equal(stop(), '');
    write(cwd, { 'test.js': 'process.exit(0)' });
    assert.equal(stop(false), '');
    write(cwd, { 'test.js': 'process.exit(2)' });
    assert.equal(JSON.parse(stop(false)).decision, 'block');
  });
});

describe('Antigravity hook fixtures (simulated events)', () => {
  it('stamps with --antigravity in injectSteps format and handles partial installs', (t) => {
    const stampPath = join(KIT, 'skills/check/scripts/stamp.mjs');
    const plain = execFileSync(process.execPath, [stampPath], { encoding: 'utf8' }).trim();
    const json1 = JSON.parse(execFileSync(process.execPath, [stampPath, '--antigravity'], { encoding: 'utf8' }));
    assert.deepEqual(json1, { injectSteps: [{ systemMessage: { systemMessage: plain } }] });

    const partial = tempFolder(t);
    write(partial, { 'skills/check/SKILL.md': '---\nname: check\ndescription: Check\n---\n' });
    const p1 = execFileSync(process.execPath, [stampPath, partial, '--antigravity'], { encoding: 'utf8' });
    const p2 = execFileSync(process.execPath, [stampPath, '--antigravity', partial], { encoding: 'utf8' });
    assert.equal(p1, p2);
    assert.match(JSON.parse(p1).injectSteps[0].systemMessage.systemMessage, /^agent-kit loaded, stamp [a-f0-9]{8}$/);
  });

  it('emits session-start injectSteps and memoizes setup by conversationId', (t) => {
    const { cwd, git } = repo(t, {
      [POLICY]: { setup: 'node setup.js' },
      'setup.js': "const fs = require('fs'); fs.appendFileSync('.git/runs','x'); if (!fs.existsSync('ready')) process.exit(1)",
    });
    git('switch', '-q', '-c', 'feat/work');
    const id = randomUUID();
    const event = { hookEventName: 'SessionStart', conversationId: id, cwd };
    const start = (setup) => runHook('session-start', event, { AGENT_KIT_SETUP: setup });

    const failed = JSON.parse(start('needed').stdout);
    assert.match(failed.injectSteps[0].systemMessage.systemMessage, /Setup failed/);
    write(cwd, { ready: '' });
    assert.equal(start('needed').stdout, '');
    assert.equal(start('needed').stdout, '');
    assert.equal(readFileSync(join(cwd, '.git/runs'), 'utf8'), 'xx');

    git('switch', '-q', 'main');
    const onMain = JSON.parse(runHook('session-start', { hookEventName: 'SessionStart', conversationId: id, cwd }).stdout);
    assert.match(onMain.injectSteps[0].systemMessage.systemMessage, /This checkout is on main/);
  });

  it('handles PreInvocation budget reminder once for workers/reviewers, skips non-workers and subagents', (t) => {
    const { cwd } = repo(t, { [POLICY]: { budget: 1000 } });
    const id = randomUUID();
    const invoke = (extra = {}) =>
      runHook('budget', {
        hookEventName: 'PreInvocation',
        invocationNum: 0,
        conversationId: id,
        transcriptPath: join(cwd, 'missing-transcript.jsonl'),
        cwd,
        ...extra,
      }).stdout;

    assert.equal(invoke({ lastUserInput: 'Fix the header' }), '');
    assert.equal(invoke({ lastUserInput: 'kit-role: worker\n\nBuild it', rootConversationId: randomUUID() }), '');

    const first = JSON.parse(invoke({ lastUserInput: 'kit-role: worker\n\nBuild it', rootConversationId: id }));
    assert.match(first.injectSteps[0].systemMessage.systemMessage, /Context usage unknown/);
    assert.equal(invoke({ invocationNum: 1, lastUserInput: 'kit-role: worker\n\nBuild it', rootConversationId: id }), '');

    const reviewId = randomUUID();
    const reviewFirst = JSON.parse(
      invoke({ conversationId: reviewId, lastUserInput: 'Instructions:\nkit-role: review\nInspect branch' }),
    );
    assert.match(reviewFirst.injectSteps[0].systemMessage.systemMessage, /Context usage unknown/);
    assert.equal(invoke({ conversationId: reviewId, invocationNum: 1, lastUserInput: 'kit-role: review' }), '');
  });

  it('outputs decision continue on Stop failure, respects continuationActive and terminationReason', (t) => {
    const { cwd } = repo(t, { [POLICY]: { quickChecks: 'node test.js' } });
    const stop = (extra = {}) =>
      runHook('quick-checks', {
        hookEventName: 'Stop',
        conversationId: randomUUID(),
        cwd,
        terminationReason: 'NO_TOOL_CALL',
        continuationActive: false,
        ...extra,
      }).stdout;

    write(cwd, { 'test.js': 'process.exit(1)' });
    const blocked = JSON.parse(stop());
    assert.equal(blocked.decision, 'continue');
    assert.match(blocked.reason, /`node test.js` fails/);

    assert.equal(stop({ continuationActive: true }), '');
    assert.equal(stop({ terminationReason: 'USER_CANCELED' }), '');
    assert.equal(stop({ terminationReason: 'MAX_INVOCATIONS' }), '');
    assert.equal(stop({ terminationReason: 'ERROR' }), '');

    // When continuationActive is omitted, identical failing work only triggers once.
    const noFlag = () =>
      runHook('quick-checks', { hookEventName: 'Stop', conversationId: randomUUID(), cwd, terminationReason: 'NO_TOOL_CALL' }).stdout;
    assert.equal(JSON.parse(noFlag()).decision, 'continue');
    assert.equal(noFlag(), '');

    write(cwd, { 'test.js': 'process.exit(0)' });
    assert.equal(stop(), '');
  });
});
