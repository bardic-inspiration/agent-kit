// How fast a plan is built: what to spare when tokens and time can't both be. docs/process.md describes
// it. It changes how step PRs land and how many run at once, never how a build is reviewed or what its
// final PR must pass.

export const SPEEDS = {
  normal: { suits: 'Most work' },
  fast: { suits: 'When time is short and usage is not' },
};
export const DEFAULT_SPEED = 'normal';
