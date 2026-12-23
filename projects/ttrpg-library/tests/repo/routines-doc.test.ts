import { describe, expect, it } from 'vitest';
import { read, repo, unresolved } from '#tests/support/repo-names.ts';

// docs/generation.md#routine-prompts (Routine prompts), docs/generation.md#run-order (Routine run order); issue #65.
const DOC = 'docs/routines.md';
const doc = read(DOC);

/** The body of the `##` section with this heading, up to the next `##`. */
const section = (heading: string): string => {
  const start = doc.indexOf(`\n## ${heading}\n`);
  if (start === -1) return '';
  const next = doc.indexOf('\n## ', start + 1);
  return doc.slice(start, next === -1 ? undefined : next);
};

/** The contents of each fenced code block in a section. */
const fences = (markdown: string): string[] => [...markdown.matchAll(/^```\w*\n([\s\S]*?)^```$/gm)].map((m) => m[1]!);

describe(DOC, () => {
  it('names only repo paths, npm scripts, and defaults keys that exist', () => {
    expect(unresolved(doc, repo)).toEqual([]);
  });

  it('has one canonical prompt each for the scheduled and on-demand routines', () => {
    const scheduled = fences(section('Scheduled prompt'));
    const onDemand = fences(section('On-demand prompt'));
    expect(scheduled).toHaveLength(1);
    expect(onDemand.length).toBeGreaterThanOrEqual(1);
    // The on-demand routine is the same prompt (docs/generation.md#routine-prompts), with its inputs added.
    for (const prompt of onDemand) expect(prompt.startsWith(scheduled[0]!.trimEnd())).toBe(true);
  });

  it('lists the eight docs/generation.md#run-order steps in order', () => {
    const steps = [...section('Run order').matchAll(/^### (\d)\. (.+)$/gm)].map((m) => `${m[1]}. ${m[2]}`);
    expect(steps).toEqual([
      '1. Sync',
      '2. Revisions first',
      '3. Revise requests',
      '4. Import requests',
      '5. Content requests',
      '6. Gap-fill',
      '7. Ambiguity',
      '8. Stale claims',
    ]);
  });

  /** The body of the run-order step with this number, up to the next `###`. */
  const step = (n: number): string => {
    const order = section('Run order');
    const start = order.search(new RegExp(`^### ${n}\\. `, 'm'));
    if (start === -1) return '';
    const next = order.indexOf('\n### ', start + 1);
    return order.slice(start, next === -1 ? undefined : next);
  };

  it('wires import and content requests to the generate skill, and imports to the import script', () => {
    expect(step(4)).toContain('`.claude/skills/generate/SKILL.md`');
    expect(step(4)).toContain('`npm run import`');
    expect(step(4)).toContain('`config/licenses.json`');
    expect(step(5)).toContain('`.claude/skills/generate/SKILL.md`');
  });

  it('wires revisions and revise requests to the revise skill', () => {
    expect(step(2)).toContain('`.claude/skills/revise/SKILL.md`');
    expect(step(3)).toContain('`.claude/skills/revise/SKILL.md`');
  });

  it('wires gap-fill to the picker and the generate skill', () => {
    expect(step(6)).toContain('`npm run gap-fill`');
    expect(step(6)).toContain('`.claude/skills/generate/SKILL.md`');
    expect(step(6)).toContain('`defaults.gapFill.enabled`');
    expect(step(6)).toContain('`defaults.gapFill.count`');
  });

  it('marks no step unavailable', () => {
    expect(doc).not.toMatch(/not yet available/i);
  });

  it('pushes only to content-lane routine branches', () => {
    const branches = new Set([...doc.matchAll(/`((?:gen|revise|manual|dev|spike)\/)[^`]*`/g)].map((m) => m[1]));
    expect([...branches].sort()).toEqual(['gen/', 'revise/']);
  });
});
