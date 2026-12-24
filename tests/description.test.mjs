import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { closedIssues, descriptionProblems, sectionText } from '../scripts/lib/description.mjs';
import { classify, resolvePolicy } from '../scripts/lib/policy.mjs';
import { description } from './helpers.mjs';

const policy = resolvePolicy();
const problems = ({ title = 'feat: add a thing', body = description(), head = 'feat/thing', base = 'main', paths = ['src/a.js'] }) => {
  const { kind, docsOnly } = classify(policy, { head, base, title, paths });
  return descriptionProblems({ title, body, kind, docsOnly, policy }).join('\n');
};

describe('a PR description', () => {
  it('passes when every section is there', () => assert.equal(problems({}), ''));

  for (const [name, input, message] of [
    ['a missing section', { body: description({ 'For the owner': null }) }, /Add a "## For the owner" section/],
    ['an empty section, and says what to write', { body: description({ 'For the owner': '' }) }, /"## For the owner" is empty. Write "None."/],
    ['a section that holds only a comment', { body: description({ Summary: '<!-- What and why -->' }) }, /"## Summary" is empty/],
    ['a TL;DR that is not at the top', { body: `## Notes\n\nx\n\n${description()}` }, /Move "## TL;DR" to the top/],
    ["the template's comments", { body: `<!-- Title: ... -->\n${description()}` }, /guidance comments/],
    ['a Closes line with no number', { body: description({ Summary: 'x\n\nCloses #' }) }, /names no issue/],
    ['a breaking title with no explanation', { title: 'feat(api)!: drop it' }, /BREAKING CHANGE/],
    ['a title in another form', { title: 'Add a thing' }, /type\(scope\): imperative subject/],
    ['a long title', { title: `feat: ${'x'.repeat(80)}` }, /86 characters; the limit is 72/],
    ['a final PR that closes nothing', { head: 'integration/1-x', body: description({ Summary: 'x' }) }, /every sub-issue/],
  ]) {
    it(`fails for ${name}`, () => assert.match(problems(input), message));
  }

  it('accepts a breaking change that is explained', () => {
    assert.equal(problems({ title: 'feat(api)!: drop it', body: description({ Summary: 'x\n\nBREAKING CHANGE: call `b` instead.' }) }), '');
  });
  it('asks for no Testing section on a docs-only PR', () => {
    assert.equal(problems({ title: 'docs: explain it', body: description({ Testing: null }), paths: ['docs/a.md'] }), '');
  });
  it('asks nothing of a dependency update', () => {
    assert.equal(problems({ title: 'Bump vite from 7 to 8', head: 'dependabot/npm/vite', body: '<!-- bot -->' }), '');
  });
  it('ignores comments and headings inside code', () => {
    assert.equal(problems({ body: description({ Summary: 'The template has `<!-- x -->` and:\n\n```md\n<!-- y -->\n## Heading\nCloses #\n```' }) }), '');
  });
});

it('finds the issues a description closes, and not the ones it mentions', () => {
  assert.deepEqual(closedIssues('Closes #12, fixes #13\nResolves: #14. See #15. `Closes #16`\n<!-- Closes #17 -->\ncloses #12'), [12, 13, 14]);
});

it('reads "None" as an empty section', () => {
  assert.equal(sectionText(description({ 'For the owner': 'None.' }), 'For the owner'), '');
  assert.equal(sectionText(description({ 'For the owner': '- none' }), 'for the owner'), '');
  assert.equal(sectionText(description({ 'For the owner': '- None of the icons changed.' }), 'For the owner'), '- None of the icons changed.');
});
