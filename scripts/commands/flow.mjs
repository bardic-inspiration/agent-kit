import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { KitError } from '../lib/errors.mjs';
import { agentOf, firstReads, lateReviews, resolveFlow } from '../lib/flow.mjs';
import { connect } from '../lib/github.mjs';
import { readFlow, readPlan, reviewLevel } from '../lib/plan-files.mjs';
import { loadPolicy } from '../lib/policy.mjs';
import { planFlow, pullsFor } from '../lib/run.mjs';

const part = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

/** One HTML file that needs nothing else: the layout library, the flow's rules and the flow itself. */
export function flowPage(data) {
  const parts = {
    DAGRE: part('../flow/dagre.min.js'),
    RULES: part('../lib/flow.mjs'),
    // Titles come from issues, so nothing in them may end the script early.
    DATA: JSON.stringify(data).replaceAll('<', '\\u003c'),
  };
  return part('../flow/page.html').replace(/\/\*(DAGRE|RULES|DATA)\*\//g, (_, name) => parts[name]);
}

/** A drafted flow, with the titles of whichever drafts are written so far. */
function draft(folder, usual) {
  const raw = existsSync(folder) && readFlow(folder);
  if (!raw) throw new KitError(`There is no flow.json in ${folder}.`);
  const { title, body, children } = readPlan(folder);
  const titles = Object.fromEntries(children.map((node) => [node.key, node.title]));
  return { name: raw.name ?? title ?? 'Flow', raw, titles, level: reviewLevel(body, 'plan.md', usual), out: join(folder, 'flow.html') };
}

/** A filed flow, with where each session stands. */
function filed(github, number, usual) {
  const flow = planFlow(github, number, { level: usual });
  if (!flow) throw new KitError(`#${number} has no flow: its tasks run one at a time, in order.`);
  const pulls = github.list('/pulls?state=open');
  const issues = Object.fromEntries(
    flow.sessions.map(({ key }) => [
      key,
      { state: flow.states[key], url: `https://github.com/${github.slug}/issues/${key}`, pulls: pullsFor(pulls, Number(key)).map((pull) => ({ number: pull.number, url: pull.html_url })) },
    ]),
  );
  const titles = Object.fromEntries(flow.sessions.map(({ key, title }) => [key, title]));
  return { name: flow.raw.name ?? flow.plan.title, raw: flow.raw, titles, level: flow.level, issues, asOf: new Date().toISOString(), out: join(tmpdir(), `flow-${number}.html`) };
}

/** Checks a flow, prints it step by step, and writes the page that draws it. */
export function flow({ cwd, args, options, github }) {
  if (!args[0]) throw new KitError('Usage: kit flow <folder of drafts | plan issue> [--out <file>]', 2);
  const number = /^#?(\d+)$/.exec(args[0])?.[1];
  const usual = loadPolicy(cwd).reviewLevel;
  const { out, ...data } = number ? filed(github ?? connect(cwd), number, usual) : draft(resolve(cwd, args[0]), usual);

  const sessions = resolveFlow(data.raw, data.titles, data.level);
  for (let step = 1; sessions.some((session) => session.step === step); step += 1) {
    console.log(`Step ${step}`);
    for (const session of sessions.filter((candidate) => candidate.step === step)) {
      const state = data.issues && `, ${data.issues[session.key].state}`;
      const needs = session.needs.length > 0 ? `, after ${session.needs.join(', ')}` : '';
      console.log(`  ${session.key} ${session.title} (${session.type}; ${agentOf(session)}${session.level ? `; ${session.level} level` : ''})${needs}${state ?? ''}`);
    }
  }
  console.log('\nBuilds that each review is the first to read');
  for (const { key, builds } of firstReads(sessions)) console.log(`  ${key}: ${builds.length > 0 ? `${builds.length} (${builds.join(', ')})` : 'none'}`);
  for (const note of lateReviews(sessions)) console.log(`Note: ${note}`);
  const path = options.out ? resolve(cwd, options.out) : out;
  writeFileSync(path, flowPage(data));
  console.log(`\nDrawn in ${path}`);
}
