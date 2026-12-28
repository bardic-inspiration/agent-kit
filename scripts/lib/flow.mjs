// A flow: which sessions build a plan, what each waits for, and which agent runs it. docs/flow.md
// describes the format. `kit flow` copies this file into the page it draws, so that the page applies
// the same rules; it has to run in a browser and imports nothing.

/** What a session can be, and the agent that runs it unless the flow names another. */
export const TYPES = {
  build: { about: 'Writes code and opens one PR', skill: 'next-subissue', model: 'sonnet', effort: 'medium' },
  review: { about: 'Judges what is built, and changes nothing', skill: 'review-build', model: 'opus', effort: 'medium' },
  research: { about: 'Answers a question for later sessions, and changes nothing', model: 'opus', effort: 'medium' },
  owner: { about: 'Waits for the owner to decide or do something' },
};

/**
 * How hard a review looks. `readings` is how many sessions read all of it, each on its own; `revise`,
 * how many rounds of fixes may follow each reading; `recheck`, whether a fix is itself reviewed.
 */
export const LEVELS = {
  light: { suits: 'Small changes that are easy to see and to undo', readings: 1, revise: 1, recheck: false, effort: 'low' },
  standard: { suits: 'Most work', readings: 1, revise: 1, recheck: true, effort: 'medium' },
  thorough: { suits: 'What other work is built on, and what is complex or costly to get wrong', readings: 2, revise: 2, recheck: true, effort: 'high' },
};
export const DEFAULT_LEVEL = 'standard';

export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
export const MAX_REVISE = 3;
/** The most builds one review should be the first to read. */
export const MAX_FIRST_READS = 8;
const FLOW_KEYS = ['$schema', 'name', 'sessions'];
const SESSION_KEYS = ['title', 'type', 'needs', 'lane', 'model', 'effort', 'skill', 'level', 'revise'];

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const asList = (value) => (typeof value === 'string' ? [value] : (value ?? []));
const unknown = (object, known) => Object.keys(object).filter((key) => !known.includes(key));

/** Everything each session waits for, directly or through another. Safe on a cycle. */
export function ancestors(needs) {
  const found = {};
  for (const key of Object.keys(needs)) {
    const seen = new Set();
    const queue = [...needs[key]];
    while (queue.length > 0) {
      const next = queue.pop();
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push(...(needs[next] ?? []));
    }
    found[key] = seen;
  }
  return found;
}

/**
 * Every problem in a flow as written, in words that say how to fix it. A filed flow has no "needs",
 * so the checks on how its sessions connect wait until the issues' links have been read.
 */
export function flowProblems(raw, { filed = false } = {}) {
  if (!isObject(raw) || !isObject(raw.sessions) || Object.keys(raw.sessions).length === 0) return ['A flow needs "sessions": an object with one entry per session.'];
  const problems = unknown(raw, FLOW_KEYS).map((key) => `Unknown key "${key}". Known keys: ${FLOW_KEYS.join(', ')}.`);
  if ('name' in raw && typeof raw.name !== 'string') problems.push('"name" must be text.');
  const keys = Object.keys(raw.sessions);
  const needs = {};
  for (const [key, session] of Object.entries(raw.sessions)) {
    needs[key] = [];
    if (!isObject(session)) {
      problems.push(`${key} must be an object; {} is a build that waits for nothing.`);
      continue;
    }
    const type = session.type ?? 'build';
    for (const name of unknown(session, SESSION_KEYS)) problems.push(`${key} has an unknown key "${name}". Known keys: ${SESSION_KEYS.join(', ')}.`);
    if (!Object.hasOwn(TYPES, type)) problems.push(`${key} has type "${type}"; use one of ${Object.keys(TYPES).join(', ')}.`);
    for (const name of ['title', 'lane', 'skill']) {
      if (name in session && (typeof session[name] !== 'string' || session[name].trim() === '')) problems.push(`${key}: "${name}" must be text.`);
    }
    if ('model' in session && !/^[a-z]+$/.test(session.model)) problems.push(`${key}: "model" must be a model family, such as "opus", with no version.`);
    if ('effort' in session && !EFFORTS.includes(session.effort)) problems.push(`${key} has effort "${session.effort}"; use one of ${EFFORTS.join(', ')}.`);
    if (type === 'owner' && ['model', 'effort', 'skill'].some((name) => name in session)) problems.push(`${key} is the owner's, so it takes no model, effort or skill.`);
    if ('level' in session) {
      if (type !== 'review') problems.push(`${key}: only a review takes "level".`);
      if (!Object.hasOwn(LEVELS, session.level)) problems.push(`${key} has level "${session.level}"; use one of ${Object.keys(LEVELS).join(', ')}.`);
    }
    if ('revise' in session) {
      if (type !== 'review') problems.push(`${key}: only a review takes "revise".`);
      if (!Number.isInteger(session.revise) || session.revise < 0 || session.revise > MAX_REVISE) problems.push(`${key}: "revise" must be a whole number from 0 to ${MAX_REVISE}.`);
    }
    if (!Array.isArray(asList(session.needs)) || asList(session.needs).some((need) => typeof need !== 'string')) {
      problems.push(`${key}: "needs" must be a session or a list of them.`);
      continue;
    }
    if (filed) {
      if ('needs' in session) problems.push(`${key}: a filed flow has no "needs". Set "blocked by" on issue #${key} instead.`);
      continue;
    }
    for (const need of asList(session.needs)) {
      if (keys.includes(need)) needs[key].push(need);
      else problems.push(`${key} needs ${need}, which isn't in the flow.`);
    }
    if (type === 'review' && asList(session.needs).length === 0) problems.push(`${key} is a review and needs nothing, so it has nothing to review.`);
  }

  if (filed) return problems;
  const before = ancestors(needs);
  const looped = keys.filter((key) => before[key].has(key));
  if (looped.length > 0) problems.push(`${looped.join(', ')} wait for each other. To go back after a review, give the review "revise".`);
  const last = keys.filter((key) => !keys.some((other) => needs[other].includes(key)));
  if (looped.length === 0 && (last.length !== 1 || raw.sessions[last[0]].type !== 'review')) {
    problems.push(`A flow ends in one review that everything leads to. This one ends in ${last.map((key) => `${key} (${raw.sessions[key]?.type ?? 'build'})`).join(', ')}.`);
  }
  return problems;
}

/** What a level makes of a review, unless the review says otherwise. A fix that nobody checks is made once. */
export function atLevel(level, { revise = LEVELS[level].revise } = {}) {
  const { suits, ...depth } = LEVELS[level];
  return { level, ...depth, revise: depth.recheck ? revise : Math.min(revise, 1) };
}

/** A valid flow with every default filled in, and the step each session can start at. `level` is for the reviews that name none. */
export function resolveFlow(raw, titles = {}, level = DEFAULT_LEVEL) {
  const needs = Object.fromEntries(Object.entries(raw.sessions).map(([key, session]) => [key, [...new Set(asList(session.needs))]]));
  const before = ancestors(needs);
  const steps = {};
  const stepOf = (key) => (steps[key] ??= 1 + Math.max(0, ...needs[key].map(stepOf)));
  return Object.entries(raw.sessions).map(([key, session]) => {
    const type = session.type ?? 'build';
    const { about, ...agent } = TYPES[type];
    return {
      ...agent,
      ...session,
      ...(type === 'review' && { ...atLevel(session.level ?? level, session), ...(session.effort && { effort: session.effort }) }),
      key,
      type,
      title: titles[key] ?? session.title ?? '',
      needs: needs[key],
      // What to draw: a need that another need already waits for adds a line and no information.
      direct: needs[key].filter((need) => !needs[key].some((other) => before[other].has(need))),
      step: stepOf(key),
    };
  });
}

/** Whether each session is done, ready to start, or waiting, given the ones that are done. */
export const flowStates = (sessions, done) =>
  Object.fromEntries(sessions.map(({ key, needs }) => [key, done.has(key) ? 'done' : needs.every((need) => done.has(need)) ? 'ready' : 'waiting']));

/** The builds each review is the first to read: those that reach it through no other review. */
export function firstReads(sessions) {
  const before = ancestors(Object.fromEntries(sessions.map(({ key, needs }) => [key, needs])));
  const reviews = sessions.filter(({ type }) => type === 'review');
  return reviews.map(({ key }) => {
    const earlier = reviews.filter((other) => before[key].has(other.key));
    return { key, builds: sessions.filter((session) => session.type === 'build' && before[key].has(session.key) && !earlier.some((other) => before[other.key].has(session.key))).map((session) => session.key) };
  });
}

/** What to say about each review that comes too late to be the first to read so much. One look at the end is what a light one is for. */
export const lateReviews = (sessions) =>
  firstReads(sessions)
    .filter(({ key, builds }) => builds.length > MAX_FIRST_READS && sessions.find((session) => session.key === key).level !== 'light')
    .map(({ key, builds }) => `${key} is the first review of ${builds.length} builds. Put a review after each phase, and where lanes join, so that none is the first to read more than ${MAX_FIRST_READS}.`);

/** The agent that runs a session, in a few words. */
export const agentOf = ({ type, model, effort, skill }) => (type === 'owner' ? 'you' : [model, effort, skill].filter(Boolean).join(', '));

const BLOCK = /^```json flow[ \t]*\r?\n([\s\S]*?)\r?\n```[ \t]*$/m;

/** The flow as a plan issue holds it, in its body. */
export const flowBlock = (raw) => `\`\`\`json flow\n${JSON.stringify(raw, null, 2)}\n\`\`\``;
export const flowText = (body) => BLOCK.exec(body ?? '')?.[1];
/** The same body with another flow in it. */
export const withFlow = (body, raw) => body.replace(BLOCK, () => flowBlock(raw));

/** A drafted flow as it is filed: sessions named by issue number. The issues hold the titles and, as "blocked by" links, the needs. */
export const withIssueNumbers = ({ $schema, ...raw }, numbers) => ({
  ...raw,
  sessions: Object.fromEntries(Object.entries(raw.sessions).map(([key, { title, needs, ...session }]) => [numbers[key], session])),
});
