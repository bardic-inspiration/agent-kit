import { describe, expect, it } from 'vitest';
import { checkLane, isDocsPath, laneOf } from '#scripts/lane/index.ts';

describe('laneOf', () => {
  it.each([
    ['gen/12-20261102', 'content'],
    ['revise/14-20261102', 'content'],
    ['manual/frost-wyrm', 'content'],
    ['dev/lane-ci', 'dev'],
    ['dependabot/npm_and_yarn/astro-7.5.0', 'dev'],
  ])('puts %s in the %s lane', (branch, lane) => {
    expect(laneOf(branch)).toBe(lane);
  });

  it.each(['bardic-inspiration-patch-1', 'claude/magical-cori', 'main', 'gen', 'Dev/x'])(
    'puts the unprefixed %s in the dev lane',
    (branch) => {
      expect(laneOf(branch)).toBe('dev');
    },
  );

  it('gives a spike branch no lane', () => {
    expect(laneOf('spike/question')).toBeUndefined();
  });
});

describe('checkLane', () => {
  it('fails a spike branch', () => {
    const result = checkLane({ branch: 'spike/x', paths: ['README.md'] });
    expect(result.lane).toBeUndefined();
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain('spike/');
  });

  it('passes a dev PR that touches docs only', () => {
    const result = checkLane({ branch: 'dev/docs-fix', paths: ['README.md', 'docs/workflow.md'] });
    expect(result).toEqual({
      lane: 'dev',
      contentChanged: false,
      docsOnly: true,
      originalsChanged: false,
      errors: [],
    });
  });

  it('allows a dev PR to touch content paths without a label or title tag', () => {
    const result = checkLane({
      branch: 'dev/schema-migration',
      paths: ['rulesets/dnd-5e-2024/schemas/creature.schema.json', 'content/dnd-5e-2024/creature/a.json'],
    });
    expect(result).toEqual({
      lane: 'dev',
      contentChanged: true,
      docsOnly: false,
      originalsChanged: false,
      errors: [],
    });
  });

  it('passes a content PR that touches only content paths', () => {
    const result = checkLane({
      branch: 'gen/12-20261102',
      paths: ['content/dnd-5e-2024/creature/cinder-hound.json', 'assets/images/x.png'],
    });
    expect(result).toEqual({
      lane: 'content',
      contentChanged: true,
      docsOnly: false,
      originalsChanged: false,
      errors: [],
    });
  });

  it('passes a content PR that adds an import credit to ATTRIBUTION.md', () => {
    const result = checkLane({
      branch: 'gen/12-20261102',
      paths: ['content/dnd-5e-2024/spell/bark-ward.json', 'ATTRIBUTION.md'],
    });
    expect(result.errors).toEqual([]);
    expect(checkLane({ branch: 'gen/12-20261102', paths: ['README.md', 'ATTRIBUTION.md'] }).errors[0]).toContain(
      'README.md',
    );
  });

  it('fails a content PR that touches code', () => {
    const result = checkLane({
      branch: 'gen/12-20261102',
      paths: ['content/dnd-5e-2024/creature/cinder-hound.json', 'site/src/pages/index.astro'],
    });
    expect(result.lane).toBe('content');
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain('site/src/pages/index.astro');
  });

  it('flags changes to the original-ruleset fixtures', () => {
    expect(checkLane({ branch: 'dev/originals', paths: ['tests/fixtures/originals/a.json'] }).originalsChanged).toBe(true);
    expect(checkLane({ branch: 'dev/originals', paths: ['tests/originals/a.test.ts'] }).originalsChanged).toBe(true);
    expect(checkLane({ branch: 'dev/site', paths: ['site/src/pages/index.astro'] }).originalsChanged).toBe(false);
  });
});

describe('isDocsPath (docs/workflow.md#docs-only-prs)', () => {
  it.each([
    'README.md',
    'AGENTS.md',
    'CLAUDE.md',
    'CHANGELOG.md',
    'docs/workflow.md',
    'docs/site.md',
    '.github/ISSUE_TEMPLATE/bug.md',
    '.github/PULL_REQUEST_TEMPLATE/dev.md',
  ])('treats %s as docs-only', (path) => {
    expect(isDocsPath(path)).toBe(true);
  });

  it.each([
    'docs/routines.md',
    'ATTRIBUTION.md',
    'spec/tracks/images.md',
    '.claude/skills/generate/SKILL.md',
    '.github/PULL_REQUEST_TEMPLATE/content.md',
    'rulesets/dnd-5e-2024/guidelines/creature.md',
    'site/src/pages/index.astro',
  ])('keeps %s out of docs-only so tests run', (path) => {
    expect(isDocsPath(path)).toBe(false);
  });
});
