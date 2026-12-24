// One bounded task. Git and the skill entry points are real. GitHub and CI responses are fixtures.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { it } from 'node:test';
import { filePlan } from '../scripts/commands/file-plan.mjs';
import { gatePull } from '../scripts/commands/gate.mjs';
import { next } from '../scripts/commands/plan.mjs';
import { gitIn } from '../scripts/lib/shell.mjs';
import { description, fakeGitHub, KIT, printed, pull, repo, tempFolder, write } from './helpers.mjs';

function kit(cwd, skill, ...args) {
  return execFileSync(process.execPath, [join(KIT, 'skills', skill, 'scripts/kit.mjs'), ...args], { cwd, encoding: 'utf8', stdio: 'pipe' });
}

it('builds an assigned step, resumes after red CI and checks the exact revision in a separate review clone', (t) => {
  const drafts = tempFolder(t);
  write(drafts, {
    'plan.md': '# Prices\n\nBuild #T1.',
    'T1.md': '# Round prices\n\nPart of #PLAN. Depends on: none.\nRound to the nearest cent.',
  });
  const pulls = [];
  const checkRuns = [{ name: 'gate', status: 'completed', conclusion: 'failure' }];
  const github = fakeGitHub({ pulls, checkRuns });
  assert.equal(printed(() => filePlan({ args: [drafts], options: {}, github })).error, undefined);
  const task = () => printed(() => next({ args: ['100'], github })).text;
  assert.match(task(), /next: #101 Round prices/);

  const base = 'integration/100-prices';
  const head = 'codex/assigned';
  const { cwd, git, commit } = repo(t, {
    '.agents/kit.json': { checks: 'node test.js', requiredChecks: ['gate'] },
    'SPEC.md': 'Round to the nearest cent.',
  });
  git('switch', '-q', '-c', base);
  const baseSha = commit('plan', { 'README.md': 'Prices' });
  git('push', '-q', 'origin', base);
  git('switch', '-q', '-c', head);
  const verify = () => kit(cwd, 'next-subissue', 'verify', '--base', base);
  const sha = commit('round prices', {
    'price.js': 'module.exports = x => Math.floor(x * 100)',
    'test.js': "require('assert').equal(require('./price')(1.25), 125)",
    'README.md': 'Prices always round to the nearest cent.',
    'SPEC.md': '',
  });
  assert.match(verify(), /node test.js` passes/);
  git('push', '-q', 'origin', head);
  const pr = pull({
    title: 'feat: round prices',
    body: description({ Summary: 'Round prices.\n\nCloses #101', Testing: '- `node test.js` passes.' }),
    head: { ref: head, sha },
    base: { ref: base, sha: baseSha },
    files: git('diff', '--name-only', base + '...HEAD').split('\n'),
  });
  pulls.push(pr);
  const gate = () => gatePull({ cwd, github, number: pr.number });
  assert.throws(gate, /gate: failure/);
  assert.match(task(), /open PR: #7 into integration\/100-prices/);
  write(cwd, { 'test.js': "const price = require('./price'); const assert = require('assert'); assert.equal(price(1.25), 125); assert.equal(price(1.259), 126)" });
  assert.throws(verify, /node test.js` failed/);
  pr.head.sha = commit('fix fractional cents', { 'price.js': 'module.exports = x => Math.round(x * 100)' });
  assert.match(verify(), /node test.js` passes/);
  git('push', '-q', 'origin', head);
  checkRuns[0].conclusion = 'success';
  assert.match(gate(), /passes the gate/);

  // A fresh reviewer can recover the spec and challenge the PR's claim without editing either clone.
  const review = tempFolder(t);
  git('clone', '-q', '--branch', pr.head.ref, git('remote', 'get-url', 'origin'), review);
  const read = gitIn(review);
  assert.equal(read('rev-parse', 'HEAD'), pr.head.sha);
  assert.equal(read('show', pr.base.sha + ':SPEC.md'), 'Round to the nearest cent.');
  assert.match(kit(review, 'review-build', 'claims', pr.base.sha), /always round/);
  const result = execFileSync(process.execPath, ['-p', "require('./price')(1.005)"], { cwd: review, encoding: 'utf8' });
  assert.equal(result.trim(), '100', 'the halfway case needs an explicit rounding rule');
  assert.equal(read('status', '--porcelain'), '');
  assert.equal(git('status', '--porcelain'), '');
  assert.equal(pr.state, 'open');
  assert.equal(github.state.issues.get(101).state, 'open');
});
