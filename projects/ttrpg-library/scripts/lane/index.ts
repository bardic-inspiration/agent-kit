export type Lane = 'content' | 'dev';

/** Branch prefixes per lane (docs/workflow.md#work-lanes). */
export const LANE_PREFIXES: Record<Lane, readonly string[]> = {
  content: ['gen/', 'revise/', 'manual/'],
  dev: ['dev/', 'dependabot/'],
};

/** Paths content branches may change. */
const CONTENT_PATHS = ['content/', 'assets/images/'];

/**
 * Paths outside content that a content PR may also change: an import's credit line in
 * ATTRIBUTION.md (docs/generation.md#imports). A dev PR changes them freely.
 */
const CONTENT_LANE_EXTRAS = ['ATTRIBUTION.md'];

/**
 * Paths no code or test reads, so a PR that changes only these skips `checks`
 * (docs/workflow.md#docs-only-prs). Files read by tests or scripts
 * (`docs/routines.md`, `ATTRIBUTION.md`, `spec/**`, `.claude/skills/**`,
 * guidelines, and the content PR template) are excluded so `npm test` runs on them.
 */
const DOCS_EXCEPTIONS = ['docs/routines.md', 'ATTRIBUTION.md'];

export function isDocsPath(path: string): boolean {
  if (DOCS_EXCEPTIONS.includes(path)) return false;
  if (!path.includes('/')) return path.endsWith('.md');
  if (path.startsWith('docs/')) return true;
  if (/^\.github\/ISSUE_TEMPLATE\/[^/]+\.md$/.test(path)) return true;
  return path === '.github/PULL_REQUEST_TEMPLATE/dev.md';
}

/**
 * The original-ruleset fixtures and their own tests (docs/rulesets.md#fixture-rulesets).
 * Their tests run in the `originals` job when a dev PR changes these paths.
 */
const ORIGINALS_PATHS = ['tests/fixtures/originals/', 'tests/originals/'];

export const isOriginalsPath = (path: string): boolean => ORIGINALS_PATHS.some((prefix) => path.startsWith(prefix));

export interface LaneInput {
  branch: string;
  /** Paths the PR changes, relative to the repo root. */
  paths: string[];
}

export interface LaneResult {
  lane: Lane | undefined;
  contentChanged: boolean;
  /** Every changed path is docs (and there is at least one). */
  docsOnly: boolean;
  /** The PR changes the original-ruleset fixtures or their tests. */
  originalsChanged: boolean;
  errors: string[];
}

/** Prefixes that never get a lane, so a branch under them can't merge. */
export const REJECTED_PREFIXES: readonly string[] = ['spike/'];

/**
 * A branch with a content prefix is in the content lane. `spike/` has no lane
 * and fails CI. Any other branch is in the dev lane.
 */
export function laneOf(branch: string): Lane | undefined {
  for (const lane of Object.keys(LANE_PREFIXES) as Lane[]) {
    if (LANE_PREFIXES[lane].some((prefix) => branch.startsWith(prefix))) return lane;
  }
  if (REJECTED_PREFIXES.some((prefix) => branch.startsWith(prefix))) return undefined;
  return 'dev';
}

export function isContentPath(path: string): boolean {
  return CONTENT_PATHS.some((prefix) => path.startsWith(prefix));
}

/** Applies the guard rules (docs/workflow.md#lane-rules) to a PR. */
export function checkLane({ branch, paths }: LaneInput): LaneResult {
  const lane = laneOf(branch);
  const contentChanged = paths.some(isContentPath);
  const docsOnly = paths.length > 0 && paths.every(isDocsPath);
  const originalsChanged = paths.some(isOriginalsPath);
  const errors: string[] = [];
  const list = (items: string[]) => items.map((item) => `  ${item}`).join('\n');

  if (lane === undefined) {
    errors.push(
      `Branch "${branch}" is under a prefix that can't merge (${REJECTED_PREFIXES.join(', ')}). Open the PR from a new branch.`,
    );
  } else if (lane === 'content') {
    const outside = paths.filter((path) => !isContentPath(path) && !CONTENT_LANE_EXTRAS.includes(path));
    if (outside.length > 0) {
      errors.push(
        `A content-lane PR may change only content/**, assets/images/**, and ${CONTENT_LANE_EXTRAS.join(', ')}. Outside those:\n${list(outside)}`,
      );
    }
  }
  return { lane, contentChanged, docsOnly, originalsChanged, errors };
}
