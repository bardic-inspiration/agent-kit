// Reader C: print one object from the GitHub collector's saved pages (LEDGER_GH_RAW), whole.
//   node reader-c-gh.mjs issue <n> | pr <n> | comment <id> | comments <n> [--head <chars>] | section <n> <heading regex>
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const RAW = process.env.LEDGER_GH_RAW;
const index = readFileSync(join(RAW, '_index.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const load = (e) => JSON.parse(readFileSync(join(RAW, e.file), 'utf8'));
const data = (e) => { const j = load(e); return Array.isArray(j) ? j : (j.data !== undefined && !j.url ? j.data : j); };
const pages = (re) => index.filter((e) => re.test(e.path) && e.status === 200).flatMap((e) => { const d = data(e); return Array.isArray(d) ? d : [d]; });
const [what, id, ...rest] = process.argv.slice(2);
const head = rest.includes('--head') ? Number(rest[rest.indexOf('--head') + 1]) : Infinity;
const clip = (t) => (t.length > head ? t.slice(0, head) + `\n[... ${t.length - head} more]` : t);
let issuesCache, commentsCache;
const issues = () => (issuesCache ||= pages(/\/core\/issues\?/));
const comments = () => (commentsCache ||= pages(/\/core\/issues\/comments\?/));
if (what === 'issue') { const i = issues().find((x) => x.number === Number(id)); console.log(`#${i.number} ${i.title} [${i.state}] created ${i.created_at} closed ${i.closed_at}\n`); console.log(clip(i.body || '')); }
else if (what === 'pr') { const e = index.find((x) => x.path === `repos/bardic-inspiration/core/pulls/${id}`); const p = data(e); console.log(`PR ${p.number} ${p.title} [${p.state}${p.merged ? ', merged' : ''}] ${p.head.ref} -> ${p.base.ref} created ${p.created_at} merged ${p.merged_at} closed ${p.closed_at}\n`); console.log(clip(p.body || '')); }
else if (what === 'comment') { const c = comments().find((x) => String(x.id) === String(id)); console.log(`${c.html_url} ${c.created_at} (updated ${c.updated_at})\n`); console.log(clip(c.body || '')); }
else if (what === 'comments') { for (const c of comments().filter((x) => x.issue_url.endsWith('/' + id)).sort((a, b) => a.created_at.localeCompare(b.created_at))) { console.log(`--- ${c.id} ${c.created_at} (updated ${c.updated_at})`); console.log(clip(c.body || '')); } }
else if (what === 'section') { const e = index.find((x) => x.path === `repos/bardic-inspiration/core/pulls/${id}`); const body = e ? data(e).body : issues().find((x) => x.number === Number(id)).body; const re = new RegExp(rest[0], 'i'); const lines = body.split('\n'); let on = false, lvl = 0; for (const l of lines) { const m = l.match(/^(#+)\s+(.*)/); if (m) { if (on && m[1].length <= lvl) on = false; if (!on && re.test(m[2])) { on = true; lvl = m[1].length; } } if (on) console.log(l); } }
else console.error('issue|pr|comment|comments|section');
