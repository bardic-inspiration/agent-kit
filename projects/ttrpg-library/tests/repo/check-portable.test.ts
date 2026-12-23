// lib/check runs in the browser (the create forms), so nothing it imports may reach Node.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g;
const aliases = Object.entries((JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { imports: Record<string, string> }).imports).map(
  ([key, target]) => [key.replace(/\*$/, ''), target.replace(/\*$/, '')] as const,
);

/** Every repo file reachable from `file` by relative and `#` imports, `file` included. */
function reachable(file: string, seen = new Set<string>()): Set<string> {
  if (seen.has(file)) return seen;
  seen.add(file);
  for (const match of readFileSync(join(ROOT, file), 'utf8').matchAll(SPECIFIER)) {
    const spec = match[1]!;
    const alias = aliases.find(([prefix]) => spec.startsWith(prefix));
    const target = spec.startsWith('.')
      ? resolve(ROOT, dirname(file), spec)
      : alias
        ? resolve(ROOT, alias[1], spec.slice(alias[0].length))
        : undefined;
    if (target && /\.(ts|tsx)$/.test(target)) reachable(target.slice(ROOT.length + 1), seen);
  }
  return seen;
}

describe('lib/check', () => {
  it('imports nothing from node: or scripts/', () => {
    const files = readdirSync(join(ROOT, 'lib/check')).map((f) => `lib/check/${f}`);
    const bad: string[] = [];
    for (const entry of files) {
      for (const file of reachable(entry)) {
        if (file.startsWith('scripts/')) bad.push(`${entry} → ${file}`);
        if (/\bfrom\s*['"]node:/.test(readFileSync(join(ROOT, file), 'utf8'))) bad.push(`${entry} → ${file} imports node:`);
      }
    }
    expect(bad).toEqual([]);
  });
});
