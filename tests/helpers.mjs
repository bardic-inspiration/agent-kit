import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const KIT = join(dirname(fileURLToPath(import.meta.url)), '..');

export function tempFolder(t) {
  const folder = mkdtempSync(join(tmpdir(), 'kit-test-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}

export function write(folder, files) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), typeof content === 'string' ? content : JSON.stringify(content));
  }
}

/** A clone with a remote beside it, one commit on main, and a way to run git in it. */
export function repo(t, files = {}) {
  const folder = tempFolder(t);
  const cwd = join(folder, 'work');
  const git = (...args) =>
    execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', join(folder, 'remote.git')]);
  mkdirSync(cwd);
  git('init', '-q', '-b', 'main');
  git('remote', 'add', 'origin', join(folder, 'remote.git'));
  const commit = (message, changed) => {
    write(cwd, changed);
    git('add', '-A');
    git('commit', '-q', '-m', message);
    return git('rev-parse', 'HEAD');
  };
  commit('start', { 'README.md': '# Test\n', ...files });
  git('push', '-q', '-u', 'origin', 'main');
  return { cwd, git, commit };
}

/** What a function prints, with whatever it throws. */
export function printed(run) {
  const lines = [];
  const { log } = console;
  console.log = (...args) => lines.push(args.join(' '));
  let error;
  try {
    run();
  } catch (thrown) {
    error = thrown;
  } finally {
    console.log = log;
  }
  return { text: lines.join('\n'), error };
}

export const runHook = (name, event, env = {}) =>
  spawnSync(process.execPath, [join(KIT, 'scripts/hooks', `${name}.mjs`)], { input: JSON.stringify(event), encoding: 'utf8', env: { ...process.env, CLAUDE_CODE_REMOTE: '', AGENT_KIT_SETUP: '', ...env } });

// Later than any date a test writes, and later with each merge.
let merges = 0;
const mergedAt = () => new Date(Date.parse('2027-01-01') + (merges += 1) * 1000).toISOString();

/** A comment by someone with access to the repo. */
export const said = (body, fields) => ({ body, author_association: 'OWNER', created_at: '2026-01-02T00:00:00Z', html_url: 'https://github.com/owner/repo/issues/1#c1', ...fields });

/** GitHub, in memory: the part of its API the kit calls. `checkRuns` can be a function of the commit; `onMerge` does to a real remote what a merge would, and may refuse. */
export function fakeGitHub({ issues = [], pulls = [], subIssues = {}, checkRuns = [], branches = [], comments = {}, blockedBy = {}, compare = {}, workflowRuns = [], onMerge = () => {}, statuses = () => [], commitDate = '2026-01-01T00:00:00Z' } = {}) {
  let nextNumber = 100;
  const state = { issues: new Map(issues.map((issue) => [issue.number, { id: issue.number * 1000, state: 'open', body: '', ...issue }])), subIssues, comments, blockedBy, calls: [] };
  const find = (number) => {
    const issue = state.issues.get(Number(number));
    if (!issue) throw new Error(`No issue ${number}`);
    return issue;
  };
  const labelsOf = (issue) => (issue.labels ?? []).map((label) => label.name ?? label);
  const routes = [
    ['GET', /^\/issues\/(\d+)$/, ([number]) => find(number)],
    ['GET', /^\/issues\?state=(\w+)(?:&labels=([\w-]+))?/, ([wanted, label]) => [...state.issues.values()].filter((issue) => (wanted === 'all' || issue.state === wanted) && (!label || labelsOf(issue).includes(label)))],
    ['PATCH', /^\/issues\/comments\/(.+)$/, ([id], body) => Object.assign(Object.values(state.comments).flat().find((comment) => comment.id === id), body)],
    ['POST', /^\/issues$/, (_, body) => {
      const issue = { number: nextNumber, id: nextNumber * 1000, state: 'open', ...body };
      nextNumber += 1;
      state.issues.set(issue.number, issue);
      return issue;
    }],
    ['GET', /^\/issues\/(\d+)\/comments/, ([number]) => state.comments[number] ?? []],
    ['POST', /^\/issues\/(\d+)\/comments$/, ([number], body) => {
      const list = (state.comments[number] ??= []);
      const comment = said(body.body, { id: `${number}-${list.length + 1}`, html_url: `https://github.com/owner/repo/issues/${number}#c${list.length + 1}` });
      list.push(comment);
      return comment;
    }],
    ['GET', /^\/issues\/(\d+)\/dependencies\/blocked_by/, ([number]) => (state.blockedBy[number] ?? []).map(find)],
    ['POST', /^\/issues\/(\d+)\/dependencies\/blocked_by$/, ([number], body) => {
      (state.blockedBy[number] ??= []).push([...state.issues.values()].find((issue) => issue.id === body.issue_id).number);
    }],
    ['GET', /^\/compare\/(\w+)\.\.\.(.+)$/, ([sha, head]) => ({ status: typeof compare === 'function' ? compare(sha, head) : (compare[sha] ?? 'ahead') })],
    ['GET', /^\/commits\/\w+$/, () => ({ commit: { committer: { date: commitDate } } })],
    ['PATCH', /^\/issues\/(\d+)$/, ([number], body) => Object.assign(find(number), body)],
    ['GET', /^\/issues\/(\d+)\/sub_issues/, ([number]) => (state.subIssues[number] ?? []).map(find)],
    ['POST', /^\/issues\/(\d+)\/sub_issues$/, ([number], body) => {
      const child = [...state.issues.values()].find((issue) => issue.id === body.sub_issue_id);
      (state.subIssues[number] ??= []).push(child.number);
    }],
    ['GET', /^\/pulls\/(\d+)$/, ([number]) => pulls.find((pull) => pull.number === Number(number))],
    ['GET', /^\/pulls\/(\d+)\/files/, ([number]) => pulls.find((pull) => pull.number === Number(number)).files.map((filename) => ({ filename }))],
    ['PUT', /^\/pulls\/(\d+)\/merge$/, ([number]) => {
      const target = pulls.find((candidate) => candidate.number === Number(number));
      onMerge(target);
      Object.assign(target, { state: 'closed', merged: true, merged_at: mergedAt() });
      return { merged: true };
    }],
    ['GET', /^\/pulls\?state=(\w+)(?:&base=([^&]+))?/, ([wanted, base]) => pulls.filter((pull) => pull.state === wanted && (!base || pull.base.ref === decodeURIComponent(base))).toSorted((a, b) => b.number - a.number)], // newest first, as GitHub lists them
    ['GET', /^\/commits\/(\w+)\/check-runs/, ([sha]) => ({ check_runs: typeof checkRuns === 'function' ? checkRuns(sha) : checkRuns })],
    ['GET', /^\/actions\/runs\?head_sha=\w+/, () => ({ workflow_runs: workflowRuns })],
    ['GET', /^\/commits\/(\w+)\/status$/, ([sha]) => ({ statuses: statuses(sha) })],
    ['GET', /^\/git\/matching-refs\/heads\/(.+)$/, ([prefix]) => branches.filter((name) => name.startsWith(prefix)).map((name) => ({ ref: `refs/heads/${name}` }))],
  ];
  const request = (method, path, body) => {
    state.calls.push({ method, path, body });
    for (const [verb, pattern, answer] of routes) {
      const match = verb === method && pattern.exec(path);
      if (match) return answer(match.slice(1), body);
    }
    throw new Error(`The fake GitHub has no ${method} ${path}`);
  };
  return {
    slug: 'owner/repo',
    state,
    get: (path) => request('GET', path),
    post: (path, body) => request('POST', path, body),
    patch: (path, body) => request('PATCH', path, body),
    put: (path, body) => request('PUT', path, body),
    delete: (path) => request('DELETE', path),
    list: (path, key) => (key ? request('GET', path)[key] : request('GET', path)),
  };
}

export const pull = (fields) => ({
  number: 7,
  title: 'feat: add a thing',
  body: '',
  state: 'open',
  draft: false,
  merged_at: null,
  html_url: 'https://github.com/owner/repo/pull/7',
  files: ['src/thing.js'],
  ...fields,
  head: { ref: 'feat/thing', sha: 'a'.repeat(40), repo: { full_name: 'owner/repo' }, ...fields?.head },
  base: { ref: 'main', sha: 'b'.repeat(40), repo: { full_name: 'owner/repo' }, ...fields?.base },
});

export const description = (parts = {}) =>
  Object.entries({ 'TL;DR': '- It works.', 'For the owner': 'None.', Summary: 'Adds a thing.\n\nCloses #12', Testing: '- `npm test` passes.', ...parts })
    .filter(([, text]) => text !== null)
    .map(([heading, text]) => `## ${heading}\n\n${text}`)
    .join('\n\n');
