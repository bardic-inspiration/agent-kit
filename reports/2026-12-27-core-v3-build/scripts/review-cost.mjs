#!/usr/bin/env node
// Counts the tokens this review itself used, by stage, from the transcripts of the
// coordinating session and its subagents.
//
//   node review-cost.mjs [--csv <file>]
//
// TRANSCRIPTS defaults to ~/.claude/projects. An API call is counted once, by its
// message id, with the usage of its last record.

import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const TRANSCRIPTS = process.env.TRANSCRIPTS || join(homedir(), '.claude', 'projects');

const STAGES = [
  [/^(Page the session list|Harvest transcripts)/, 'collect: read sessions'],
  [/^(Collect the GitHub ledger|Build the .* ledger)/, 'collect: build tables'],
  [/^Read(er)?\b/, 'read'],
  [/^Skeptic|^Disprove/, 'skeptic'],
];

// A model by its family; the coordinating session's own model is "session default".
function family(model) {
  return (String(model).match(/sonnet|opus|haiku/) || ['session default'])[0];
}

function walk(dir, found = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, found);
    else if (name.endsWith('.jsonl')) found.push(path);
  }
  return found;
}

const rows = [];
for (const file of walk(TRANSCRIPTS)) {
  let description = 'Coordinator';
  try {
    description = JSON.parse(readFileSync(file.replace(/\.jsonl$/, '.meta.json'), 'utf8')).description;
  } catch {
    // The coordinating session has no meta file.
  }
  const calls = new Map();
  let first = '';
  let last = '';
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line.includes('"usage"')) continue;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    const message = entry.message;
    if (entry.type !== 'assistant' || !message?.usage) continue;
    calls.set(message.id, { model: message.model, usage: message.usage });
    first ||= entry.timestamp;
    last = entry.timestamp;
  }
  const byModel = new Map();
  for (const { model, usage } of calls.values()) {
    const sum = byModel.get(model) || { calls: 0, input: 0, cache_write: 0, cache_read: 0, output: 0 };
    sum.calls += 1;
    sum.input += usage.input_tokens || 0;
    sum.cache_write += usage.cache_creation_input_tokens || 0;
    sum.cache_read += usage.cache_read_input_tokens || 0;
    sum.output += usage.output_tokens || 0;
    byModel.set(model, sum);
  }
  const stage = (STAGES.find(([pattern]) => pattern.test(description)) || [null, 'coordinate'])[1];
  for (const [model, sum] of byModel) {
    // A call that failed before the model answered has no tokens to count.
    if (sum.input + sum.cache_write + sum.cache_read + sum.output === 0) continue;
    rows.push({ stage, agent: description, model: family(model), first, last, ...sum });
  }
}

rows.sort((a, b) => a.first.localeCompare(b.first));
const header = ['stage', 'agent', 'model', 'first', 'last', 'calls', 'input', 'cache_write', 'cache_read', 'output'];
const csv = [header.join(','), ...rows.map((row) => header.map((key) => (/[",]/.test(String(row[key])) ? `"${String(row[key]).replace(/"/g, '""')}"` : row[key])).join(','))].join('\n');
const out = process.argv.includes('--csv') ? process.argv[process.argv.indexOf('--csv') + 1] : null;
if (out) writeFileSync(out, `${csv}\n`);

const stages = new Map();
for (const row of rows) {
  const sum = stages.get(row.stage) || { agents: 0, calls: 0, input: 0, cache_write: 0, cache_read: 0, output: 0 };
  sum.agents += 1;
  for (const key of ['calls', 'input', 'cache_write', 'cache_read', 'output']) sum[key] += row[key];
  stages.set(row.stage, sum);
}
console.log('stage | agents | calls | input | cache write | cache read | output');
for (const [stage, sum] of stages) console.log(`${stage} | ${sum.agents} | ${sum.calls} | ${sum.input} | ${sum.cache_write} | ${sum.cache_read} | ${sum.output}`);
