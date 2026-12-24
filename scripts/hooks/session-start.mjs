// SessionStart: in a cloud session, runs the policy's setup so its checks can run; everywhere, says
// when the branch is one that work shouldn't start from.
import { gitIn, runCommand } from '../lib/shell.mjs';
import { runHook } from './input.mjs';

runHook(({ root, policy }) => {
  const git = gitIn(root);
  const notes = [];

  if (process.env.CLAUDE_CODE_REMOTE === 'true') {
    for (const command of policy.setup) {
      const result = runCommand(command, { cwd: root, tail: 20 });
      if (!result.ok) notes.push(`Setup failed, so checks may not run: \`${command}\`\n${result.output}`);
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
  if (notes.length > 0) console.log(notes.join('\n'));
});
