// Reader C: one row per handover comment: who wrote it, what it names, what the next session's prompt and first commands did.
// argv: <flat folder> <prompts folder> <gh raw folder> <core dir>
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { readCsv, num } from './reader-c-lib.mjs';
const [FLAT, PROMPTS, GH, CORE, mode] = process.argv.slice(2);
const sessions = readCsv('sessions.csv'); const byId = Object.fromEntries(sessions.map((s) => [s.session_id, s]));
const writes = readCsv('session_writes.csv');
const comments = readCsv('comments.csv').filter((c) => c.type === 'handover');
const links = readCsv('session_links.csv');
const index = readFileSync(join(GH, '_index.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const bodies = {};
for (const e of index.filter((x) => /\/core\/issues\/comments\?/.test(x.path))) { const j = JSON.parse(readFileSync(join(GH, e.file), 'utf8')); for (const c of (j.data ?? j)) bodies[c.id] = c.body || ''; }
const git = (...a) => { try { return execFileSync('git', ['-C', CORE, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; } };
const events = (id) => { const f = join(FLAT, id + '.jsonl'); return existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean) : []; };
const out = [];
for (const c of comments) {
  const w = writes.find((x) => x.comment_id === c.id) || {};
  const s = byId[w.session_id];
  const body = bodies[c.id] || '';
  const crit = /\*\*Criteria/i.test(body) || /^#+\s*Criteria/im.test(body);
  const met = (body.match(/\bmet\b/gi) || []).length, notMet = (body.match(/\bnot met\b/gi) || []).length, notChecked = (body.match(/\bnot checked\b/gi) || []).length;
  const rules = /\*\*Rules/i.test(body), left = /\*\*Left/i.test(body) || /^#+\s*Left/im.test(body), notOn = /\*\*Not on the branch/i.test(body);
  const sha = (body.match(/`([0-9a-f]{7,40})`/) || [])[1] || '';
  const shaKnown = sha ? git('cat-file', '-t', sha) === 'commit' : null;
  const branch = (body.match(/\*\*Branch:?\*\*:?\s*`([^`]+)`/) || body.match(/[Bb]ranch `([^`]+)`/) || [])[1] || '';
  const pr = (body.match(/PR #(\d+)|\(#(\d+)\)|^\W*#(\d+) \(into/m) || []).slice(1).find(Boolean) || '';
  // the next session on the same task: the session whose `continues` names this one
  const link = links.find((l) => l.detail.includes('issuecomment-' + c.id));
  const next = link ? byId[link.session_id] : (s ? sessions.filter((x) => x.continues.split(' ').includes(s.short) && x.created_at > c.created_at).sort((a, b) => a.created_at.localeCompare(b.created_at))[0] : null);
  let np = {}, first = {};
  if (next) {
    const prompt = existsSync(join(PROMPTS, next.session_id + '.txt')) ? readFileSync(join(PROMPTS, next.session_id + '.txt'), 'utf8') : '';
    np = { links: prompt.includes(String(c.id)), namesBranch: branch ? prompt.includes(branch) : /branch it names|earlier session's branch/.test(prompt), namesSha: sha ? prompt.includes(sha.slice(0, 7)) : false, takeOver: /agent-kit:handover|Take over as/.test(prompt), standing: /[Ss]tanding instructions/.test(prompt), asClaims: /handover says|it says|says (that|every|all)|claims?\b/.test(prompt), chars: prompt.length };
    const ev = events(next.session_id); let t0 = null; let wholeDiff = null, specOnBase = null, confirm = null, firstChange = null, prOpen = null, readsComment = null;
    for (const e of ev) {
      if (e.kind !== 'assistant') continue; t0 ||= e.t;
      for (const b of e.blocks || []) {
        if (b.type !== 'tool_use') continue; const cmd = b.input?.command || ''; const p = b.input?.file_path || '';
        const min = ((Date.parse(e.t) - Date.parse(t0)) / 60000).toFixed(1);
        if (!wholeDiff && /git diff[^|;&\n]*origin\/[^\s]+\.\.\.?(HEAD|\s|$)|git diff[^|;&\n]*\.\.\.HEAD/.test(cmd)) wholeDiff = min;
        if (!specOnBase && /git show[^|;&\n]*origin\/[^\s:]+:(SPEC\.md|spec\/)/.test(cmd)) specOnBase = min;
        if (!confirm && sha && cmd.includes(sha.slice(0, 7))) confirm = min;
        if (!confirm && /git (log|rev-parse)/.test(cmd) && min < 3) confirm = confirm || ('log@' + min);
        if (!readsComment && (cmd.includes(String(c.id)) || /issues\/\d+\/comments/.test(cmd))) readsComment = min;
        if (!firstChange && (((b.name === 'Edit' || b.name === 'Write') && p && !p.startsWith('/tmp')) || /\bgit\s+commit\b/.test(cmd))) firstChange = min;
        if (!prOpen && /gh api[^|;&\n]*\/pulls(\s|['"]|$)[^|;&\n]*(-f|-F|--input|POST)/.test(cmd)) prOpen = min;
      }
    }
    first = { wholeDiff, specOnBase, confirm, readsComment, firstChange, prOpen };
  }
  out.push({ id: c.id, at: c.created_at, issue: c.number, by: s?.short || '?', role: s?.role || '', sub: c.subtype, len: c.length, crit, met, notMet, notChecked, rules, left, notOn, sha, shaKnown, branch, pr, next: next?.short || '', nextEnded: next?.ended || '', ...Object.fromEntries(Object.entries(np).map(([k, v]) => ['p_' + k, v])), ...Object.fromEntries(Object.entries(first).map(([k, v]) => ['n_' + k, v])) });
}
if (mode === 'rows') { const cols = Object.keys(out.reduce((a, r) => Object.assign(a, r), {})); console.log(cols.join('\t')); for (const r of out) console.log(cols.map((k) => r[k] ?? '').join('\t')); }
else {
  const main = out.filter((r) => r.sub !== 'addition to a handover');
  const n = main.length; const c = (f) => main.filter(f).length;
  console.log(`handover comments ${out.length}, of them additions ${out.length - n}; written by a session found: ${c((r) => r.by !== '?')}`);
  console.log(`form: has a Criteria section ${c((r) => r.crit)}; uses "not met" ${c((r) => r.notMet > 0)}; uses "not checked" ${c((r) => r.notChecked > 0)}; Rules section ${c((r) => r.rules)}; Left section ${c((r) => r.left)}; "Not on the branch" section ${c((r) => r.notOn)}`);
  console.log(`names a commit ${c((r) => r.sha)}; that commit is in the clone ${c((r) => r.shaKnown)}; names a branch ${c((r) => r.branch)}`);
  const withNext = main.filter((r) => r.next);
  const m = withNext.length; const d = (f) => withNext.filter(f).length;
  console.log(`with a next session linked: ${m}`);
  console.log(` next prompt: links the comment ${d((r) => r.p_links)}; names the branch ${d((r) => r.p_namesBranch)}; names the commit ${d((r) => r.p_namesSha)}; says take over as handover ${d((r) => r.p_takeOver)}; "Standing instructions" ${d((r) => r.p_standing)}`);
  console.log(` next session: read comments ${d((r) => r.n_readsComment)}; ran a whole-diff command ${d((r) => r.n_wholeDiff)}; before its first change ${d((r) => r.n_wholeDiff && (!r.n_firstChange || +r.n_wholeDiff <= +r.n_firstChange))}; read the spec on the base ${d((r) => r.n_specOnBase)}; opened a PR ${d((r) => r.n_prOpen)}; whole diff before the PR ${d((r) => r.n_prOpen && r.n_wholeDiff && +r.n_wholeDiff <= +r.n_prOpen)}`);
  const fc = withNext.map((r) => +r.n_firstChange).filter((x) => !Number.isNaN(x)).sort((a, b) => a - b);
  console.log(` next session minutes to first change: n ${fc.length} median ${fc[Math.floor(fc.length / 2)]} p75 ${fc[Math.floor(fc.length * .75)]} max ${fc.at(-1)}`);
}
