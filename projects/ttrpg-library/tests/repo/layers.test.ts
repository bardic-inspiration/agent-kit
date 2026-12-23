// The dependency layers (docs/architecture.md#repository-layout): config, schemas, rulesets, and
// lib are the core and import neither scripts nor site, and scripts and site never import each other.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const SKIP = new Set(['node_modules', 'dist', 'dist-originals', '.astro']);
const SOURCE = /\.(ts|tsx|astro|mjs)$/;
const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)['"]([^'"]+)['"]/g;

const aliases = Object.entries((JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { imports: Record<string, string> }).imports).map(
  ([key, target]) => [key.replace(/\*$/, ''), target.replace(/\*$/, '')] as const,
);

function sources(dir: string): string[] {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((item) => {
    const path = `${dir}/${item.name}`;
    if (item.isDirectory()) return SKIP.has(item.name) ? [] : sources(path);
    return SOURCE.test(item.name) ? [path] : [];
  });
}

/** The repo path a relative or `#` specifier names, or undefined for a package or `@library` import. */
function resolveSpecifier(file: string, specifier: string): string | undefined {
  if (specifier.startsWith('.')) return relative(ROOT, resolve(ROOT, dirname(file), specifier)).split(sep).join('/');
  const alias = aliases.find(([prefix]) => specifier.startsWith(prefix));
  return alias ? join(alias[1], specifier.slice(alias[0].length)).replace(/^\.\//, '') : undefined;
}

const imports = (file: string): string[] =>
  [...readFileSync(join(ROOT, file), 'utf8').matchAll(SPECIFIER)].flatMap((match) => resolveSpecifier(file, match[1]!) ?? []);

const under = (path: string, folder: string): boolean => path === folder || path.startsWith(`${folder}/`);

/** Files under `from` that import something under one of `forbidden`, as "file → target". */
function violations(from: string, forbidden: string[], allowed: Record<string, string[]> = {}): string[] {
  return sources(from).flatMap((file) =>
    imports(file)
      .filter((target) => forbidden.some((folder) => under(target, folder)) && !(allowed[file] ?? []).includes(target))
      .map((target) => `${file} → ${target}`),
  );
}

// The Open5e translators still render with the site's composers; each entry here is a recorded
// leak, deleted when the translators stop importing site code.
const TRANSLATOR_LEAKS: Record<string, string[]> = {
  'lib/translators/open5e/condition.ts': ['site/src/rulesets/dnd-5e-2024/lib/wording.ts'],
  'lib/translators/open5e/creature.ts': ['site/src/rulesets/dnd-5e-2024/lib/creature.ts', 'site/src/rulesets/dnd-5e-2024/lib/wording.ts'],
  'lib/translators/open5e/equipment.ts': ['site/src/rulesets/dnd-5e-2024/lib/wording.ts'],
  'lib/translators/open5e/item.ts': ['site/src/rulesets/dnd-5e-2024/lib/wording.ts'],
  'lib/translators/open5e/spell.ts': ['site/src/rulesets/dnd-5e-2024/lib/spell.ts', 'site/src/rulesets/dnd-5e-2024/lib/wording.ts'],
};

// A generic component that still imports D&D wording: a recorded leak for the Rulesets track
// (#403), deleted when the component stops importing it.
const SHARED_LEAKS: Record<string, string[]> = {
  'site/src/components/shared/Contents.astro': ['site/src/rulesets/dnd-5e-2024/lib/wording.ts'],
};

describe('dependency layers', () => {
  it('keeps site/ from importing scripts/, apart from the style guide', () => {
    const allowed = {
      'site/src/styleguide/StyleGuide.astro': ['scripts/build-index/index.ts', 'scripts/validate/schema.ts'],
    };
    expect(violations('site', ['scripts'], allowed)).toEqual([]);
  });

  it('keeps scripts/ from importing site/', () => {
    expect(violations('scripts', ['site'])).toEqual([]);
  });

  it('keeps lib/ and rulesets/ from importing scripts/ or site/', () => {
    expect(violations('lib', ['scripts', 'site'], TRANSLATOR_LEAKS)).toEqual([]);
    expect(violations('rulesets', ['scripts', 'site'])).toEqual([]);
  });

  it('keeps components/shared/ to shared, icons, and lib code', () => {
    const shared = 'site/src/components/shared';
    const stray = sources(shared).flatMap((file) =>
      imports(file)
        .filter((target) => under(target, 'site/src'))
        .filter((target) => !['site/src/components/shared', 'site/src/icons', 'site/src/lib'].some((folder) => under(target, folder)))
        .filter((target) => !(SHARED_LEAKS[file] ?? []).includes(target))
        .map((target) => `${file} → ${target}`),
    );
    expect(stray).toEqual([]);
  });

  it('finds an import across layers', () => {
    expect(resolveSpecifier('scripts/a/b.ts', '#site/lib/url.ts')).toBe('site/src/lib/url.ts');
    expect(resolveSpecifier('scripts/a/b.ts', '../../site/src/lib/url.ts')).toBe('site/src/lib/url.ts');
    expect(resolveSpecifier('scripts/a/b.ts', 'node:path')).toBeUndefined();
  });
});
