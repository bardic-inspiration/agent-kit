import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { checkLane } from './index.ts';

// The `guard` job in validate.yml (docs/workflow.md#ci-checks). Passes the PR's
// branch and base/head commits via environment variables.
const env = (name: string): string => {
  const value = process.env[name];
  if (value === undefined) throw new Error(`${name} is not set`);
  return value;
};

const diff = execFileSync('git', ['diff', '--name-only', `${env('BASE_SHA')}...${env('HEAD_SHA')}`], {
  encoding: 'utf8',
});
const paths = diff.split('\n').filter(Boolean);
const { lane, contentChanged, docsOnly, originalsChanged, errors } = checkLane({
  branch: env('BRANCH'),
  paths,
});

console.log(
  `Lane: ${lane ?? 'none'}. ${paths.length} paths changed; content changed: ${contentChanged}; docs only: ${docsOnly}; originals changed: ${originalsChanged}.`,
);
for (const error of errors) {
  // One annotation per error; %0A keeps multi-line messages together.
  console.log(`::error title=Guard rules::${error.replaceAll('\n', '%0A')}`);
}
if (process.env.GITHUB_OUTPUT) {
  appendFileSync(
    process.env.GITHUB_OUTPUT,
    `lane=${lane ?? ''}\ncontent-changed=${contentChanged}\ndocs-only=${docsOnly}\noriginals-changed=${originalsChanged}\n`,
  );
}
process.exitCode = errors.length > 0 ? 1 : 0;
