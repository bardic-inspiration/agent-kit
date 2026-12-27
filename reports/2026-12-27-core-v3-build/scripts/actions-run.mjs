#!/usr/bin/env node
// Runs the actions-*.mjs scripts in the order they depend on each other.
//
//   LEDGER_RAW=<raw> node actions-run.mjs
//
// writes -> orchestrator (reads session_writes.csv) -> messages -> idle (reads the three) -> check.

import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

for (const name of ['actions-writes.mjs', 'actions-orchestrator.mjs', 'actions-messages.mjs', 'actions-idle.mjs', 'actions-check.mjs']) {
  console.log(`\n== ${name}`);
  const run = spawnSync(process.execPath, [join(import.meta.dirname, name)], { stdio: 'inherit', env: process.env });
  if (run.status !== 0) process.exit(run.status ?? 1);
}
