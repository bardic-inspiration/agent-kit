import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { matchesAny } from '../scripts/lib/globs.mjs';
import { classify, policyProblems, resolvePolicy } from '../scripts/lib/policy.mjs';
import { KIT } from './helpers.mjs';

const kindOf = (policy, pull) => classify(policy, { title: 'feat: x', paths: ['src/a.js'], ...pull }).kind;

describe('globs', () => {
  for (const [value, glob, expected] of [
    ['integration/103-game', 'integration/*', true],
    ['integration/a/b', 'integration/*', false],
    ['README.md', '**/*.md', true],
    ['docs/deep/a.md', '**/*.md', true],
    ['docs/deep/a.mdx', '**/*.md', false],
    ['content/spells/a.json', 'content/**', true],
    ['contents/a.json', 'content/**', false],
  ]) {
    it(`${glob} ${expected ? 'matches' : 'does not match'} ${value}`, () => assert.equal(matchesAny(value, [glob]), expected));
  }
});

describe('kinds of PR', () => {
  const policy = resolvePolicy();
  for (const [name, merge, pull] of [
    ['standalone', 'merge', { head: 'fix/crash', base: 'main' }],
    ['standalone', 'merge', { head: 'claude/assigned-name', base: 'main' }],
    ['step', 'squash', { head: 'claude/assigned-name', base: 'integration/103-game-model' }],
    ['final', 'merge', { head: 'integration/103-game-model', base: 'main' }],
    ['spike', 'never', { head: 'spike/offline-sync', base: 'main' }],
    ['spike', 'never', { head: 'claude/assigned-name', base: 'main', title: 'spike: can it sync offline?' }],
    ['spike', 'never', { head: 'spike/offline-sync', base: 'integration/103-game-model' }],
    ['release', 'merge', { head: 'release/v2.0.0', base: 'main', title: 'release: v2.0.0' }],
    ['dependency', 'merge', { head: 'dependabot/npm_and_yarn/vite-8', base: 'main', title: 'Bump vite' }],
    ['stacked', 'merge', { head: 'feat/b', base: 'feat/a' }],
  ]) {
    it(`${pull.head} into ${pull.base} (${pull.title ?? 'feat: x'}) is ${name}, merged by ${merge}`, () => {
      const kind = kindOf(policy, pull);
      assert.equal(kind.name, name);
      assert.equal(kind.merge, merge);
    });
  }

  it('lets an agent merge steps only', () => {
    assert.deepEqual(policy.kinds.filter((kind) => kind.agentMerge).map((kind) => kind.name), ['step']);
  });
});

describe("a repo's own policy", () => {
  const policy = resolvePolicy({
    checks: ['npm run check', 'npm test'],
    docsChecks: 'npm run links',
    docs: { except: ['docs/routines.md'] },
    groups: { art: ['assets/**'], content: 'content/**' },
    kinds: {
      content: { head: ['gen/*', 'manual/*'], paths: ['content/**', 'ATTRIBUTION.md'], checks: 'npm run validate', titlePattern: '^Add ' },
      standalone: { agentMerge: true },
    },
  });

  it('adds a kind ahead of the ones that match any branch', () => {
    const result = classify(policy, { head: 'gen/spells', base: 'main', paths: ['content/a.json', 'site/b.ts'] });
    assert.equal(result.kind.name, 'content');
    assert.deepEqual(result.outside, ['site/b.ts']);
    assert.deepEqual(result.checks, ['npm run validate']);
    assert.deepEqual(result.groups, ['content']);
  });

  it('changes one setting of a built-in kind and keeps the rest', () => {
    const kind = kindOf(policy, { head: 'fix/x', base: 'main' });
    assert.equal(kind.agentMerge, true);
    assert.equal(kind.merge, 'merge');
  });

  it('gives a docs-only change the docs checks, unless a path is excepted', () => {
    const change = (paths) => classify(policy, { head: 'docs/x', base: 'main', paths });
    assert.deepEqual(change(['README.md', 'docs/a.md']).checks, ['npm run links']);
    assert.equal(change(['README.md', 'docs/routines.md']).docsOnly, false);
    assert.equal(change([]).docsOnly, false);
  });
});

describe('a mistake in the policy file', () => {
  for (const [name, raw, message] of [
    ['a misspelled key', { check: 'npm test' }, /Unknown key "check"/],
    ['a misspelled key in a kind', { kinds: { step: { method: 'merge' } } }, /Unknown key "method" in kind "step"/],
    ['an unknown merge method', { kinds: { step: { merge: 'fast-forward' } } }, /merge "fast-forward"/],
    ['a kind that would match every PR', { kinds: { content: { paths: ['content/**'] } } }, /needs "head" or "title"/],
    ['generated files with no paths', { generated: { rebuild: 'npm run record' } }, /"generated" must be an object with "paths"/],
    ['a misspelled key for generated files', { generated: { paths: 'data/**', command: 'x' } }, /Unknown key "command" in "generated"/],
    ['a review level it does not know', { reviewLevel: 'exhaustive' }, /"reviewLevel" must be one of light, standard, thorough/],
    ['a budget in words', { orchestratorBudget: '300k' }, /"orchestratorBudget" must be a whole number/],
    ['a broken pattern', { kinds: { content: { title: '(' } } }, /Kind "content": Invalid regular expression/],
  ]) {
    it(`names ${name}`, () => {
      assert.match(policyProblems(raw).join('\n'), message);
      assert.throws(() => resolvePolicy(raw), message);
    });
  }
});

it('the JSON Schema and the code accept the same keys', () => {
  const schema = JSON.parse(readFileSync(join(KIT, 'docs/policy.schema.json'), 'utf8'));
  const keysNamed = (raw) => /Known keys: (.*)\./.exec(policyProblems(raw)[0])[1].split(', ').sort();
  assert.deepEqual(Object.keys(schema.properties).filter((key) => key !== '$schema').sort(), keysNamed({ nope: 1 }));
  assert.deepEqual(Object.keys(schema.$defs.kind.properties).sort(), keysNamed({ kinds: { step: { nope: 1 } } }));
});

it('the default context budgets are the same in the code, the docs, the schema and the sentinel skill', () => {
  const read = (path) => readFileSync(join(KIT, path), 'utf8');
  const { budget, orchestratorBudget } = resolvePolicy();
  assert.equal(JSON.parse(read('docs/policy.schema.json')).properties.budget.default, budget);
  assert.ok(read('docs/policy.md').includes(`| \`budget\` | \`${budget}\` |`));
  assert.ok(read('skills/sentinel/references/claude-code.md').includes(`(${budget / 1000}k tokens by default)`));
  assert.equal(JSON.parse(read('docs/policy.schema.json')).properties.orchestratorBudget.default, orchestratorBudget);
  assert.ok(read('docs/policy.md').includes(`| \`orchestratorBudget\` | \`${orchestratorBudget}\` |`));
  assert.ok(read('skills/sentinel/SKILL.md').includes(`${orchestratorBudget / 1000}k tokens`));
});
