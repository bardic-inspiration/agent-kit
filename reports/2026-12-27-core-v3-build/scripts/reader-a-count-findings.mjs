#!/usr/bin/env node
// Reader A: counts the separate faults listed in each issue the final review filed (#443 to #463),
// as the bullets and table rows between "## Problem" and the next "## " heading of its body.
//   LEDGER_GH_RAW=<gh cache> node reader-a-count-findings.mjs
// An estimate: one bullet can hold two faults, and a lead-in bullet none.
import { readdirSync, readFileSync } from 'node:fs';
const S = (process.env.LEDGER_GH_RAW || '/tmp/claude-0/s/823107305685/scratchpad/gh') + '/core/issues';
const issues = {};
for (const f of readdirSync(S)) { if (!/^issues_state_all/.test(f)) continue;
  for (const i of JSON.parse(readFileSync(`${S}/${f}`, 'utf8'))) issues[i.number] = i; }
let total = 0, run = 0;
const from = Number(process.argv[2] || 443), to = Number(process.argv[3] || 463);
for (let n = from; n <= to; n++) { const i = issues[n]; if (!i || i.pull_request) continue;
  const m = /## (?:Problem|What happened)\n([\s\S]*?)(?=\n## |$)/.exec(i.body || ''); const part = m ? m[1] : '';
  const lines = part.split('\n');
  const bullets = lines.filter((l) => /^\s*- /.test(l)).length;
  const rows = lines.filter((l) => /^\|/.test(l) && !/^\|\s*-/.test(l)).length;
  const tables = lines.filter((l) => /^\|\s*-/.test(l)).length; // one header row per table
  const count = bullets + rows - tables;
  total += count; console.log(`#${n} ${i.state} faults~${count} (bullets ${bullets}, table rows ${rows - tables}) ${i.title}`);
}
console.log(`total ~${total}`);
