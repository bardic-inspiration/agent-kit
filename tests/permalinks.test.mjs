// The links a plan's issues carry: pinned to a commit, checked before anything is filed, and in the build's base.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { branch } from '../scripts/commands/branch.mjs';
import { filePlan } from '../scripts/commands/file-plan.mjs';
import { anchors } from '../scripts/lib/permalinks.mjs';
import { fakeGitHub, printed, repo, write } from './helpers.mjs';

const SPEC = '# Spec\n\n## The store\n\nIt keeps saves.\n\n```\n## Not a heading\n```\n';
function drafted(t, tasks) {
  const made = repo(t, { 'SPEC.md': SPEC, 'docs/a b.md': '# A\n', 'src/x.js': '1\n' });
  const folder = join(made.cwd, '..', 'drafts');
  write(folder, { 'plan.md': '# Saves\n\nSee [the design](SPEC.md).', ...tasks });
  const github = fakeGitHub();
  return { ...made, github, file: (options = {}) => printed(() => filePlan({ cwd: made.cwd, args: [folder], options, github })) };
}

it('reads headings the way GitHub makes anchors of them', () => {
  assert.deepEqual([...anchors('# A `kit` run, twice!\n## Same\n## Same\n### [Link](x.md) & more_here ##\n```\n# code\n```\n')], ['a-kit-run-twice', 'same', 'same-1', 'link--more_here']);
});

describe('links in drafts', () => {
  it('are pinned to the commit, and only where they are links to files', (t) => {
    const { file, github, git } = drafted(t, {
      'T1.md': '# A\n\nBuilds [the store](SPEC.md#the-store), in [src](src/) and [x](./src/x.js#L1), [notes](docs/a%20b.md).\n\nNot [out](https://example.com/a.md), [here](#x) or `[code](nope.md)`.\n\n```\n[code](nope.md)\n```',
    });
    assert.equal(file().error, undefined);
    const at = (type) => `https://github.com/owner/repo/${type}/${git('rev-parse', 'HEAD')}`;
    assert.equal(github.state.issues.get(100).body, `See [the design](${at('blob')}/SPEC.md).`);
    assert.equal(
      github.state.issues.get(101).body,
      `Builds [the store](${at('blob')}/SPEC.md#the-store), in [src](${at('tree')}/src) and [x](${at('blob')}/src/x.js#L1), [notes](${at('blob')}/docs/a%20b.md).\n\nNot [out](https://example.com/a.md), [here](#x) or \`[code](nope.md)\`.\n\n\`\`\`\n[code](nope.md)\n\`\`\``,
    );
  });
  it('stop the filing when they lead nowhere or to a commit GitHub lacks', (t) => {
    const { file, github, commit } = drafted(t, { 'T1.md': '# A\n\n[a](SPEC.md#not-a-heading) [b](gone.md) [c](../out.md)' });
    commit('more', { 'y.txt': 'y' });
    const { message } = file().error;
    assert.match(message, /T1 links to SPEC\.md#not-a-heading, and that file has no such heading/);
    assert.match(message, /T1 links to gone\.md, which isn't in the last commit/);
    assert.match(message, /T1 links to \.\.\/out\.md/);
    assert.match(message, /not on GitHub yet: push this branch first/);
    assert.deepEqual(github.state.calls, []);
  });
  it('are missed when one task has none to the spec and others do', (t) => {
    const { file } = drafted(t, { 'T1.md': '# A\n\n[s](SPEC.md)', 'T2.md': '# B\n\nThe store section.' });
    assert.match(file({ 'dry-run': true }).text, /^Note: no link to the spec in T2\./);
  });
});

it('a build starts only from a base that holds the spec its issues link to', (t) => {
  const { cwd, git } = repo(t);
  const sha = 'c'.repeat(40);
  const issues = [{ number: 100, title: 'Saves' }, { number: 101, title: 'A', body: `[s](https://github.com/Owner/repo/blob/${sha}/SPEC.md#x)` }];
  const make = (status) => printed(() => branch({ cwd, args: ['integration', '100'], options: { create: true }, github: fakeGitHub({ issues, subIssues: { 100: [101] }, compare: { [sha]: status } }) }));
  assert.match(make('diverged').error.message, /#100 links to files at ccccccc, which isn't in main yet\. Merge its spec PR first/);
  assert.equal(git('ls-remote', '--heads', 'origin', 'integration/*'), '');
  assert.equal(make('ahead').text, 'integration/100-saves');
  assert.match(git('ls-remote', '--heads', 'origin', 'integration/*'), /integration\/100-saves/);
});
