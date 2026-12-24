import { loadPolicy } from '../lib/policy.mjs';
import { KitError } from '../lib/errors.mjs';
import { connect } from '../lib/github.mjs';
import { desiredRulesets, desiredSettings, differences } from '../lib/rulesets.mjs';

/** The rulesets GitHub holds now, in full, by name. */
function liveRulesets(github) {
  const own = github.list('/rulesets?includes_parents=false');
  return new Map(own.map((ruleset) => [ruleset.name, github.get(`/rulesets/${ruleset.id}`)]));
}

/** `show` prints what GitHub should hold, `check` compares, `apply` changes the repository's settings to match. */
export function rulesets({ cwd, args, github }) {
  const action = args[0] ?? 'check';
  if (!['show', 'check', 'apply'].includes(action)) throw new KitError('Usage: kit rulesets [show | check | apply]', 2);
  const policy = loadPolicy(cwd);
  const wanted = desiredRulesets(policy);
  const settings = desiredSettings(policy);
  if (action === 'show') return console.log(JSON.stringify({ settings, rulesets: wanted }, null, 2));

  const api = github ?? connect(cwd);
  if (action === 'apply') {
    const live = liveRulesets(api);
    api.patch('', settings);
    for (const ruleset of wanted) {
      const id = live.get(ruleset.name)?.id;
      if (id) api.put(`/rulesets/${id}`, ruleset);
      else api.post('/rulesets', ruleset);
    }
  }

  const live = liveRulesets(api);
  const problems = [
    ...differences(settings, api.get('')).map((problem) => `settings: ${problem}`),
    ...wanted.flatMap((ruleset) =>
      live.has(ruleset.name) ? differences(ruleset, live.get(ruleset.name)).map((problem) => `"${ruleset.name}" ${problem}`) : [`"${ruleset.name}" does not exist`],
    ),
  ];
  const others = [...live.keys()].filter((name) => !wanted.some((ruleset) => ruleset.name === name));
  if (others.length > 0) console.log(`Other rulesets, left alone; GitHub applies the strictest of all that match: ${others.join(', ')}`);
  if (problems.length > 0) throw new KitError(`GitHub doesn't match the policy:\n${problems.map((problem) => `  - ${problem}`).join('\n')}`);
  console.log("GitHub's rulesets and merge settings match the policy.");
}
