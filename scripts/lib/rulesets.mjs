// GitHub's side of the policy: what its rulesets and merge settings must say for the merge-style
// table to be enforced by GitHub rather than remembered by whoever merges.
import { matchesAny } from './globs.mjs';

/** The methods the policy gives PRs into the default branch. */
const mainMethods = (policy) => {
  const kinds = policy.kinds.filter((kind) => kind.merge !== 'never' && (!kind.base || matchesAny(policy.defaultBranch, kind.base)));
  return [...new Set(kinds.map((kind) => kind.merge))].sort();
};

export function desiredRulesets(policy) {
  const main = {
    name: 'agent-kit: default branch',
    target: 'branch',
    enforcement: 'active',
    conditions: { ref_name: { include: ['~DEFAULT_BRANCH'], exclude: [] } },
    rules: [
      { type: 'deletion' },
      { type: 'non_fast_forward' },
      {
        type: 'pull_request',
        parameters: {
          allowed_merge_methods: mainMethods(policy),
          dismiss_stale_reviews_on_push: false,
          require_code_owner_review: false,
          require_last_push_approval: false,
          required_approving_review_count: 0,
          required_review_thread_resolution: false,
        },
      },
    ],
  };
  if (policy.requiredChecks.length > 0) {
    main.rules.push({
      type: 'required_status_checks',
      parameters: {
        required_status_checks: policy.requiredChecks.map((context) => ({ context })),
        strict_required_status_checks_policy: policy.strictChecks,
      },
    });
  }
  // No merge-method rule here. That rule also blocks direct pushes, and an integration branch
  // catches up with main by a pushed merge commit. `kit gate --merge` passes the method instead.
  const integration = {
    name: 'agent-kit: integration branches',
    target: 'branch',
    enforcement: 'active',
    conditions: { ref_name: { include: ['refs/heads/integration/*'], exclude: [] } },
    rules: [{ type: 'non_fast_forward' }],
  };
  return [main, integration];
}

/** Merge settings of the repository itself: a method a ruleset requires must also be allowed here. */
export function desiredSettings(policy) {
  const used = new Set(policy.kinds.map((kind) => kind.merge));
  return {
    allow_merge_commit: used.has('merge'),
    allow_squash_merge: used.has('squash'),
    allow_rebase_merge: used.has('rebase'),
    ...(used.has('merge') && { merge_commit_title: 'PR_TITLE', merge_commit_message: 'PR_BODY' }),
    ...(used.has('squash') && { squash_merge_commit_title: 'PR_TITLE', squash_merge_commit_message: 'PR_BODY' }),
    allow_auto_merge: true,
    delete_branch_on_merge: true,
  };
}

/** Where `actual` lacks something `desired` says, as paths. Extra fields GitHub adds are ignored. */
export function differences(desired, actual, path = '') {
  if (Array.isArray(desired)) {
    if (!Array.isArray(actual)) return [`${path}: missing`];
    const key = (item) => (typeof item === 'object' ? (item.type ?? item.context) : item);
    const missing = desired.flatMap((item) => {
      const match = actual.find((candidate) => key(candidate) === key(item));
      if (match === undefined) return [`${path}: missing ${key(item)}`];
      return typeof item === 'object' ? differences(item, match, `${path}.${key(item)}`) : [];
    });
    const extra = actual.filter((item) => !desired.some((candidate) => key(candidate) === key(item))).map((item) => `${path}: also has ${key(item)}`);
    return [...missing, ...extra];
  }
  if (typeof desired === 'object' && desired !== null) {
    return Object.entries(desired).flatMap(([name, value]) => differences(value, actual?.[name], path ? `${path}.${name}` : name));
  }
  return desired === actual ? [] : [`${path}: ${JSON.stringify(actual)}, should be ${JSON.stringify(desired)}`];
}
