// Reader C: trace sampled lines of the build from the final tree back to commit, PR, issue and spec link.
//   LEDGER_GH_RAW=<gh raw> node reader-c-trace.mjs <core dir> <file:line> ...
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readCsv } from './reader-c-lib.mjs';
const [dir, ...targets] = process.argv.slice(2);
const GH = process.env.LEDGER_GH_RAW;
const git = (...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8', maxBuffer: 1 << 28 });
const prs = Object.fromEntries(readCsv('prs.csv').map((p) => [p.number, p]));
const tasks = Object.fromEntries(readCsv('tasks.csv').map((t) => [t.number, t]));
const index = readFileSync(join(GH, '_index.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const issueBody = (n) => { for (const e of index.filter((x) => /\/core\/issues\?/.test(x.path))) { const j = JSON.parse(readFileSync(join(GH, e.file), 'utf8')); const list = Array.isArray(j) ? j : j.data; const i = list.find((x) => String(x.number) === String(n)); if (i) return i.body || ''; } return ''; };
for (const t of targets) {
  const [file, line] = t.split(':');
  const text = git('show', `af177c6:${file}`).split('\n')[line - 1];
  const b = git('blame', '-l', '-s', '-L', `${line},${line}`, 'af177c6', '--', file).split(' ')[0].replace('^', '');
  const subject = git('show', '-s', '--format=%s', b).trim(), when = git('show', '-s', '--format=%cI', b).trim();
  const firstParentOf = git('rev-list', '--first-parent', 'af177c6^2').includes(b) ? 'on the integration branch first-parent line' : git('rev-list', '--first-parent', 'af177c6').includes(b) ? 'on main first-parent' : 'not on a first-parent line';
  const pr = (subject.match(/\(#(\d+)\)\s*$/) || [])[1];
  console.log(`\n${t}\n  line: ${String(text).trim().slice(0, 150)}\n  commit ${b.slice(0, 8)} ${when} ${subject.slice(0, 110)} [${firstParentOf}]`);
  if (!pr || !prs[pr]) { console.log('  PR: none named in the subject'); continue; }
  const p = prs[pr];
  console.log(`  PR ${pr} (${p.kind}${p.is_batch === 'true' ? ', batch' : ''}) closes: ${p.closes || '-'} | part of: ${p.part_of || '-'} | carried PRs: ${p.carried_prs || '-'} | carried branches: ${(p.carried_branches_without_pr || '-').slice(0, 120)}`);
  for (const n of (p.closes || '').split(' ').filter(Boolean).slice(0, 40)) {
    const k = tasks[n]; if (!k) continue;
    const body = issueBody(n); const spec = [...body.matchAll(/\]\((https:\/\/github\.com\/[^)]*\/(SPEC\.md|spec\/[^)#]*)(#[^)]*)?)\)/g)].map((m) => m[2] + (m[3] || '')).slice(0, 3);
    console.log(`    #${n} ${k.state} in_plan ${k.in_plan} | ${k.title.slice(0, 60)} | spec: ${spec.join(', ') || 'none linked'}`);
  }
}
