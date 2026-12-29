// The policy: one file per repo (.agents/kit.json) that says what kinds of PR it has, how each one
// merges, what its description must hold, and which checks it runs. Everything else in the kit reads
// it from here. docs/policy.md describes the format.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { KitError } from './errors.mjs';
import { DEFAULT_LEVEL, LEVELS } from './flow.mjs';
import { matchesAny } from './globs.mjs';
import { DEFAULT_SPEED, SPEEDS } from './speed.mjs';

export const POLICY_PATH = '.agents/kit.json';

/** In a kind's `base`, stands for the policy's default branch, as it does in GitHub's rulesets. */
const DEFAULT_BRANCH = '~DEFAULT_BRANCH';

const SECTIONS = ['TL;DR', 'For the owner', 'Summary', 'Testing'];
const MERGE_METHODS = ['merge', 'squash', 'rebase', 'never'];

/**
 * The kinds of PR, in the order they are tried; the first match wins. `head` and `title` are two ways
 * to mark the same kind, because an agent platform may assign the branch name; `base` must match too.
 */
const KINDS = {
  dependency: {
    about: 'A dependency update opened by a bot',
    head: ['dependabot/**', 'renovate/**'],
    merge: 'merge',
    titlePattern: null,
    sections: [],
  },
  revert: {
    about: "GitHub's Revert button",
    title: ['^Revert "'],
    merge: 'merge',
    titlePattern: null,
    sections: [],
  },
  spike: {
    about: 'Throwaway code that answers a question',
    head: ['spike/**'],
    title: ['^spike[(:]'],
    merge: 'never',
  },
  final: {
    about: 'A finished build, from its integration branch',
    head: ['integration/*'],
    base: [DEFAULT_BRANCH],
    merge: 'merge',
  },
  step: {
    about: 'One sub-issue of an orchestrated build',
    base: ['integration/*'],
    merge: 'squash',
    agentMerge: true,
  },
  release: {
    about: 'A release',
    title: ['^release: '],
    base: [DEFAULT_BRANCH],
    merge: 'merge',
  },
  standalone: {
    about: 'A fix, feature or docs change on its own',
    base: [DEFAULT_BRANCH],
    merge: 'merge',
  },
  stacked: {
    about: 'A PR into any other branch',
    merge: 'merge',
  },
};

const DEFAULTS = {
  defaultBranch: 'main',
  setup: [],
  checks: [],
  docsChecks: [],
  quickChecks: [],
  docs: { paths: ['**/*.md'], except: [] },
  groups: {},
  title: {
    pattern: '^(feat|fix|docs|test|refactor|perf|chore|ci|build|style|release)(\\([a-z0-9][a-z0-9._/-]*\\))?!?: \\S',
    help: 'type(scope): imperative subject',
    max: 72,
  },
  requiredChecks: [],
  checksInCI: [],
  generated: { paths: [], rebuild: [] },
  strictChecks: true,
  reviewLevel: DEFAULT_LEVEL,
  buildSpeed: DEFAULT_SPEED,
  budget: 500_000,
  orchestratorBudget: 300_000,
  cleanup: { branches: ['spike/**', '**/*-screenshots'], days: 14 },
};

const KIND_KEYS = ['about', 'head', 'title', 'base', 'merge', 'agentMerge', 'titlePattern', 'sections', 'paths', 'checks'];
const LISTS = ['setup', 'checks', 'docsChecks', 'quickChecks', 'requiredChecks', 'checksInCI'];
const GENERATED_KEYS = Object.keys(DEFAULTS.generated);
const asList = (value) => (typeof value === 'string' ? [value] : value);

/** Every problem in a policy file as written, in words that say how to fix it. */
export function policyProblems(raw) {
  const problems = [];
  const known = ['$schema', 'kinds', ...Object.keys(DEFAULTS)];
  const isStrings = (value) => Array.isArray(asList(value)) && asList(value).every((item) => typeof item === 'string');
  for (const key of Object.keys(raw)) {
    if (!known.includes(key)) problems.push(`Unknown key "${key}". Known keys: ${known.slice(1).join(', ')}.`);
  }
  for (const key of LISTS) {
    if (key in raw && !isStrings(raw[key])) problems.push(`"${key}" must be a string or a list of strings.`);
  }
  for (const key of ['budget', 'orchestratorBudget']) {
    if (key in raw && !(Number.isInteger(raw[key]) && raw[key] > 0)) problems.push(`"${key}" must be a whole number of tokens.`);
  }
  if ('reviewLevel' in raw && !Object.hasOwn(LEVELS, raw.reviewLevel)) problems.push(`"reviewLevel" must be one of ${Object.keys(LEVELS).join(', ')}.`);
  if ('buildSpeed' in raw && !Object.hasOwn(SPEEDS, raw.buildSpeed)) problems.push(`"buildSpeed" must be one of ${Object.keys(SPEEDS).join(', ')}.`);
  if ('generated' in raw) {
    const { generated } = raw;
    if (typeof generated !== 'object' || generated === null || !isStrings(generated.paths) || !isStrings(generated.rebuild ?? [])) problems.push('"generated" must be an object with "paths" and, if a command writes them, "rebuild".');
    else for (const key of Object.keys(generated)) if (!GENERATED_KEYS.includes(key)) problems.push(`Unknown key "${key}" in "generated". Known keys: ${GENERATED_KEYS.join(', ')}.`);
  }
  for (const [name, kind] of Object.entries(raw.kinds ?? {})) {
    for (const key of Object.keys(kind)) {
      if (!KIND_KEYS.includes(key)) problems.push(`Unknown key "${key}" in kind "${name}". Known keys: ${KIND_KEYS.join(', ')}.`);
    }
    if ('merge' in kind && !MERGE_METHODS.includes(kind.merge)) {
      problems.push(`Kind "${name}" has merge "${kind.merge}"; use one of ${MERGE_METHODS.join(', ')}.`);
    }
    if (!(name in KINDS) && !kind.head && !kind.title) {
      problems.push(`Kind "${name}" needs "head" or "title", or it would match every PR.`);
    }
    for (const pattern of [...(asList(kind.title) ?? []), kind.titlePattern].filter(Boolean)) {
      try {
        new RegExp(pattern);
      } catch (error) {
        problems.push(`Kind "${name}": ${error.message}.`);
      }
    }
  }
  return problems;
}

/** The policy in force: the defaults, with what the repo's file changes. */
export function resolvePolicy(raw = {}) {
  const problems = policyProblems(raw);
  if (problems.length > 0) throw new KitError(`${POLICY_PATH} is not valid:\n${problems.map((p) => `  ${p}`).join('\n')}`);

  const policy = { ...DEFAULTS, ...raw };
  for (const key of ['docs', 'title', 'cleanup', 'generated']) policy[key] = { ...DEFAULTS[key], ...raw[key] };
  for (const key of LISTS) policy[key] = asList(policy[key]);
  for (const key of GENERATED_KEYS) policy.generated[key] = asList(policy.generated[key]);

  // A repo's own kinds go before the ones that match on the base alone, which would claim every PR.
  const own = Object.entries(raw.kinds ?? {});
  const merged = Object.entries(KINDS).map(([name, kind]) => [name, { ...kind, ...raw.kinds?.[name] }]);
  const added = own.filter(([name]) => !(name in KINDS)).map(([name, kind]) => [name, { merge: 'merge', base: [DEFAULT_BRANCH], ...kind }]);
  const at = merged.findIndex(([name]) => name === 'final');
  merged.splice(at, 0, ...added);

  policy.kinds = merged.map(([name, kind]) => ({
    about: '',
    agentMerge: false,
    titlePattern: policy.title.pattern,
    sections: SECTIONS,
    ...kind,
    name,
    head: asList(kind.head),
    title: asList(kind.title),
    base: asList(kind.base)?.map((base) => (base === DEFAULT_BRANCH ? policy.defaultBranch : base)),
    checks: asList(kind.checks) ?? policy.checks,
  }));
  return policy;
}

export function loadPolicy(root = process.cwd()) {
  const path = join(root, POLICY_PATH);
  if (!existsSync(path)) return { ...resolvePolicy(), found: false };
  let raw;
  try {
    raw = JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    throw new KitError(`${POLICY_PATH} is not valid JSON: ${error.message}`);
  }
  return { ...resolvePolicy(raw), found: true };
}

/**
 * What a PR is, from things CI can compute: its branch, base, title and changed paths. Never a label,
 * which an agent can forget and which changes after CI has read it.
 */
export function classify(policy, { head, base, title = '', paths = [] }) {
  const kind = policy.kinds.find((candidate) => {
    if (candidate.base && !matchesAny(base, candidate.base)) return false;
    if (!candidate.head && !candidate.title) return true;
    return matchesAny(head, candidate.head ?? []) || (candidate.title ?? []).some((pattern) => new RegExp(pattern).test(title));
  });
  const docsOnly = paths.length > 0 && paths.every((path) => matchesAny(path, policy.docs.paths) && !matchesAny(path, policy.docs.except));
  return {
    kind,
    docsOnly,
    groups: Object.keys(policy.groups).filter((name) => paths.some((path) => matchesAny(path, asList(policy.groups[name])))),
    checks: docsOnly ? policy.docsChecks : kind.checks,
    outside: kind.paths ? paths.filter((path) => !matchesAny(path, kind.paths)) : [],
  };
}

/** The merge-style table, printed from the data that enforces it. */
export function kindsTable(policy) {
  const code = (items) => items.map((item) => `\`${item}\``).join(', ');
  const rows = policy.kinds.map((kind) => {
    const marks = [kind.head && `branch ${code(kind.head)}`, kind.title && `title ${code(kind.title)}`].filter(Boolean);
    const merge = kind.merge === 'never' ? 'never merges' : kind.merge === 'merge' ? 'merge commit' : kind.merge;
    return `| ${kind.name} | ${kind.about} | ${marks.join(' or ') || 'any'} | ${kind.base ? code(kind.base) : 'any'} | ${merge} | ${kind.agentMerge ? 'agent' : 'person'} |`;
  });
  return ['| Kind | What it is | Marked by | Into | Method | Merged by |', '|---|---|---|---|---|---|', ...rows].join('\n');
}
