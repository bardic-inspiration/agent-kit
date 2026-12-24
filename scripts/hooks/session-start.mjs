// SessionStart: in a cloud session, runs the policy's setup so its checks can run; everywhere, says
// when the branch is one that work shouldn't start from.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gitIn, runCommand } from '../lib/shell.mjs';
import { injectStep, runHook, sessionId } from './input.mjs';

runHook(({ event, root, policy, host }) => {
  const git = gitIn(root);
  const notes = [];

  // Codex can be local or pre-provisioned. Only run setup on an explicit signal.
  const setup = process.env.AGENT_KIT_SETUP;
  const needed = setup === 'needed' || (!setup && process.env.CLAUDE_CODE_REMOTE === 'true');
  const id = sessionId(event);
  if (needed && policy.setup.length) {
    const memo = join(git('rev-parse', '--path-format=absolute', '--git-dir'), 'kit-setup');
    const key = JSON.stringify([id, policy.setup]);
    if (!id || !existsSync(memo) || readFileSync(memo, 'utf8') !== key) {
      for (const command of policy.setup) {
        const result = runCommand(command, { cwd: root, tail: 20 });
        if (!result.ok) notes.push(`Setup failed, so checks may not run: \`${command}\`\n${result.output}`);
      }
      if (id && !notes.length) writeFileSync(memo, key);
    }
  }

  const main = policy.defaultBranch;
  if (git.ok('fetch', '-q', 'origin', main)) {
    const branch = git.try('rev-parse', '--abbrev-ref', 'HEAD');
    const [behind, ahead] = (git.try('rev-list', '--left-right', '--count', 'FETCH_HEAD...HEAD') ?? '0\t0').split('\t').map(Number);
    if (branch === main) {
      // Stated as a fact, because a session obeys an instruction from a hook over what the user asked.
      notes.push(`This checkout is on ${main}${behind > 0 ? `, ${behind} commits behind origin/${main}` : ''}. Work here normally starts on a branch from origin/${main}, unless the user or AGENTS.md says otherwise.`);
    } else if (behind > 0) {
      notes.push(`Branch ${branch} is ${behind} commits behind origin/${main}${ahead === 0 ? ' and has no commits of its own' : ''}.`);
    }
  }
  if (notes.length > 0) {
    const text = notes.join('\n');
    console.log(host === 'antigravity' ? JSON.stringify(injectStep(text)) : text);
  }
});
