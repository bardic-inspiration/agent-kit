// Reader C: every seeded sample, drawn in one place so the draws can be repeated. Seed 472, mulberry32.
//   node reader-c-sample.mjs handovers | prs | owner | lines <core dir>
import { execFileSync } from 'node:child_process';
import { readCsv, rng, draw, num } from './reader-c-lib.mjs';
const what = process.argv[2];
const random = rng(472);
if (what === 'handovers') {
  const s = readCsv('sessions.csv').filter((x) => num(x.handover_bodies) > 0 || x.ended === 'handed_over');
  const strata = { worker: s.filter((x) => x.role === 'worker'), fixer: s.filter((x) => x.role === 'fixer'), reviewer: s.filter((x) => x.role === 'reviewer'), batch_or_gather: s.filter((x) => x.role === 'batch_or_gather') };
  for (const [k, v] of Object.entries(strata)) console.log(k, v.length, 'drawn:', draw(v, k === 'worker' ? 4 : k === 'fixer' ? 3 : 0, random, (x) => x.session_id).map((x) => `${x.short} (${x.issues_title || x.title.slice(0, 30)})`).join(', '));
}
if (what === 'prs') {
  const p = readCsv('prs.csv').filter((x) => x.merged === 'true' && x.base_ref.startsWith('integration/'));
  const batch = p.filter((x) => x.is_batch === 'true'), step = p.filter((x) => x.is_batch !== 'true');
  const early = step.filter((x) => x.merged_at < '2026-12-25T12'), mid = step.filter((x) => x.merged_at >= '2026-12-25T12' && x.merged_at < '2026-12-26T06'), late = step.filter((x) => x.merged_at >= '2026-12-26T06');
  console.log('merged step PRs', step.length, 'batch', batch.map((x) => x.number).join(' '));
  for (const [k, v] of Object.entries({ early, mid, late })) console.log(k, v.length, 'drawn:', draw(v, 3, random, (x) => x.number.padStart(4, '0')).map((x) => x.number).join(', '));
  const carried = readCsv('prs.csv').filter((x) => x.merged !== 'true' && x.carried_by_pr);
  console.log('carried (closed unmerged, carried by a merged PR)', carried.length, 'drawn:', draw(carried, 3, random, (x) => x.number.padStart(4, '0')).map((x) => `${x.number} (by ${x.carried_by_pr})`).join(', '));
}
if (what === 'lines') {
  const dir = process.argv[3];
  const git = (...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8', maxBuffer: 1 << 28 });
  // files the build changed: main before the final merge against the integration branch's last commit
  const files = git('diff', '--name-only', '--diff-filter=AM', 'af177c6^1', 'af177c6^2').trim().split('\n').filter((f) => !f.startsWith('data/') && !f.endsWith('.jsonl') && !f.includes('validators/'));
  const groups = { src: files.filter((f) => f.startsWith('src/')), tests: files.filter((f) => f.startsWith('tests/')), rulesets: files.filter((f) => f.startsWith('rulesets/')), docs: files.filter((f) => f.startsWith('docs/') || f.endsWith('.md')) };
  for (const [k, v] of Object.entries(groups)) {
    for (const f of draw(v, 3, random)) {
      const added = git('diff', '-U0', 'af177c6^1', 'af177c6^2', '--', f).split('\n').reduce((acc, l) => { const m = l.match(/^@@ -\S+ \+(\d+)(?:,(\d+))?/); if (m) { const n = m[2] === undefined ? 1 : Number(m[2]); for (let i = 0; i < n; i++) acc.push(Number(m[1]) + i); } return acc; }, []);
      if (!added.length) { console.log(k, f, '(no added line)'); continue; }
      const line = added[Math.floor(random() * added.length)];
      console.log(k, `${f}:${line}`);
    }
  }
}
if (what === 'owner') {
  const p = readCsv('prs.csv').filter((x) => x.merged === 'true' && x.base_ref.startsWith('integration/'));
  console.log('drawn for "For the owner" trace:', draw(p, 8, random, (x) => x.number.padStart(4, '0')).map((x) => x.number).join(', '));
}
