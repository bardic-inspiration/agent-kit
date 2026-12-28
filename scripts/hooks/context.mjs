// Bounded samples. An incomplete JSON line at either cut is normal.
import { readPart } from './input.mjs';

function entries(text) {
  return text.split('\n').flatMap((line) => {
    try {
      const entry = JSON.parse(line);
      return entry?.type ? [entry] : [];
    } catch {
      return [];
    }
  });
}

function claude(start, end) {
  const first = start.find((entry) => entry.type === 'user' && !entry.isSidechain);
  const last = end.findLast((entry) => entry.type === 'assistant' && !entry.isSidechain && entry.message?.usage);
  const usage = last?.message.usage;
  const content = first?.message?.content;
  return {
    prompt: Array.isArray(content) ? content.map((block) => block.text).join('\n') : content,
    tokens: usage && usage.input_tokens + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0) + (usage.output_tokens ?? 0),
  };
}

function codex(start, end) {
  const first = start.find((entry) => entry.type === 'event_msg' && entry.payload?.type === 'user_message');
  const last = end.findLast((entry) => entry.type === 'event_msg' && entry.payload?.type === 'token_count');
  const info = last?.payload.info;
  // The last call already includes cached input. Cumulative usage can exceed the window many times.
  return { prompt: first?.payload.message, tokens: info?.last_token_usage?.total_tokens, window: info?.model_context_window };
}

/**
 * What a prompt says its session is. An orchestrator writes some prompts itself, so any word that
 * starts with "review" is a review, and any other word the kit doesn't know counts as a worker, in
 * `unknown` too. A session with no such line has no role.
 */
export function roleIn(prompt) {
  const word = /^kit-role:[ \t]*([\w-]+)\s*$/m.exec(prompt ?? '')?.[1];
  if (!word) return null;
  if (/^review/i.test(word)) return { role: 'review' };
  const role = word.toLowerCase();
  return ['worker', 'orchestrator'].includes(role) ? { role } : { role: 'worker', unknown: word };
}

const startOf = (path) => entries(readPart(path, 512 * 1024, 'start'));
const readerFor = (start) => (start.some((entry) => entry.type === 'session_meta' || entry.type === 'event_msg') ? codex : claude);

/** The role of the session a transcript belongs to, without its context. */
export function roleOf(path) {
  const start = startOf(path);
  return roleIn(readerFor(start)(start, []).prompt);
}

/** A session's role and context. `assumed` is the role of one whose prompt names none, if something else shows it. */
export function context(path, { budget: usual, orchestratorBudget }, assumed) {
  const start = startOf(path);
  const end = entries(readPart(path, 1024 * 1024, 'end'));
  const reader = readerFor(start);
  const { prompt, tokens, window } = reader(start, end);
  const { role, unknown } = roleIn(prompt) ?? { role: assumed };
  if (!role) return null;
  const budget = role === 'orchestrator' ? orchestratorBudget : usual;
  // Claude Code can run the hook before it has written the first reply, so no usage means a new session.
  if (reader === claude && tokens === undefined) return null;
  // Leave room to finish a step and write the handover. The actual compaction point may be earlier.
  const limit = Number.isSafeInteger(window) && window > 0 ? Math.min(budget, Math.floor(window * 0.75)) : budget;
  return { role, unknown, limit, tokens: Number.isSafeInteger(tokens) && tokens > 0 ? tokens : null };
}
