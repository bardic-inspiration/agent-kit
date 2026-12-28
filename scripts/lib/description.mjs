// Reads and checks PR titles and descriptions. The description is the project's record: its first
// section is for the owner, reading on a phone, and the rest is for the agents that come after.
const CLOSING = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?\s+#(\d+)/gi;

/** The text without code, where a comment or a `Closes #` is an example rather than the real thing. */
const withoutBlocks = (body) => body.replace(/^(```|~~~)[\s\S]*?^\1.*$/gm, '');
const withoutCode = (body) => withoutBlocks(body).replace(/`[^`\n]*`/g, '');
const withoutComments = (text) => text.replace(/<!--[\s\S]*?-->/g, '');
/** The lines a text says itself, and not in a code block or a comment. */
export const ownLines = (text) => withoutComments(withoutBlocks(text));

/** The text without the blank lines around it and the indentation its lines share. */
function dedent(text) {
  const lines = text.replace(/^(?:[ \t]*\n)+/, '').trimEnd().split('\n');
  const shared = Math.min(...lines.filter((line) => line.trim()).map((line) => line.search(/\S/)));
  return lines.map((line) => line.slice(shared)).join('\n');
}

/** The `##` sections of a description, in order. */
export function sections(body) {
  const found = [];
  let fence = null;
  for (const line of body.replaceAll('\r\n', '\n').split('\n')) {
    const mark = /^(```|~~~)/.exec(line)?.[1];
    if (mark) fence = fence === null ? mark : fence === mark ? null : fence;
    const heading = fence === null && /^##\s+(.+?)\s*#*$/.exec(line)?.[1];
    if (heading) found.push({ heading, lines: [] });
    else found.at(-1)?.lines.push(line);
  }
  return found.map(({ heading, lines }) => ({ heading, text: dedent(lines.join('\n')) }));
}

const sameHeading = (a, b) => a.toLowerCase() === b.toLowerCase();

/** One section's text, or an empty string when it is missing or says only "None". */
export function sectionText(body, heading) {
  const text = dedent(withoutComments(sections(body).find((section) => sameHeading(section.heading, heading))?.text ?? ''));
  return /^[-*]?\s*none\.?$/i.test(text) ? '' : text;
}

/** The issues a description closes, by the keywords GitHub reads. */
export const closedIssues = (body) => [...new Set([...withoutComments(withoutCode(body)).matchAll(CLOSING)].map((match) => Number(match[1])))];

/** The issues a body says it is part of, as a task does of its plan. */
export const partOf = (body) => [...new Set([...withoutComments(withoutCode(body)).matchAll(/\bpart of:?\s+#(\d+)/gi)].map((match) => Number(match[1])))];

/** The issues a PR is for: those it closes, or else those it says it is part of, as a review's fixes do. */
export function namedIssues(body) {
  const closed = closedIssues(body);
  return closed.length > 0 ? closed : partOf(body);
}

/** A list item: its indentation, its checkbox if it has one, and its words. */
const ITEM = /^(\s*)(?:[-*+]|\d+[.)])\s+(\[[ xX]\]\s+)?(\S.*)$/;
/** What starts a remark among the items of a list, as a heading or as a line of its own. */
const ASIDE = /^\W*(?:notes?|remarks?|hints?|non-goals|(?:not in|out of) scope)\b/i;

/**
 * The text under the first heading of an issue that matches, at whatever level it is, down to the next
 * one of that level. A deeper heading may group the items, or begin an aside, which is left out.
 */
function under(body, heading) {
  const lines = [];
  let level = 0;
  let fence = null;
  let aside = false;
  for (const line of withoutComments((body ?? '').replaceAll('\r\n', '\n')).split('\n')) {
    const mark = /^(```|~~~)/.exec(line)?.[1];
    if (mark) fence = fence === null ? mark : fence === mark ? null : fence;
    const [, marks, text] = (fence === null && !mark && /^(#{1,6})\s+(.+?)[\s:#]*$/.exec(line)) || [];
    if (marks && level > 0 && marks.length <= level) break;
    if (marks && level === 0 && heading.test(text)) level = marks.length;
    else if (level > 0 && fence === null && !mark) {
      if (marks) aside = ASIDE.test(text);
      else if (/^[^\s\-+\d]/.test(line) && !ITEM.test(line) && ASIDE.test(line)) aside = true;
      if (!aside) lines.push(line);
    }
  }
  return lines;
}

/** The items listed under a heading of an issue, such as a task's acceptance criteria. Items under an item are its details. */
export function checklist(body, heading) {
  const items = under(body, heading).flatMap((line) => {
    const [, indent, box, text] = ITEM.exec(line) ?? [];
    return text && !/^\s*([-*])(?:\s*\1){2,}\s*$/.test(line) ? [{ depth: indent.length, box: Boolean(box), text: text.trim() }] : [];
  });
  // Where some have a checkbox, the rest are remarks.
  const listed = items.some(({ box }) => box) ? items.filter(({ box }) => box) : items;
  const top = Math.min(...listed.map(({ depth }) => depth));
  return listed.filter(({ depth }) => depth === top).map(({ text }) => text);
}
export const ACCEPTANCE = /^acceptance criteria\b/i;
export const DONE_WHEN = /^done$|^done when\b|\bdone["”]? means\b|^definition of done\b/i;

/** The verdicts in a text: list items that start "Met:", "Not met:" or "Not checked:". One that is `nested` under another is a detail of it, and answers no criterion of its own. */
export function judged(text) {
  const found = [];
  let within = Infinity;
  for (const line of withoutComments(text ?? '').split(/\r?\n/)) {
    const [, indent, , said] = ITEM.exec(line) ?? [];
    if (said === undefined) continue;
    const nested = indent.length > within;
    const verdict = /^\**(met|not met|not checked)\**\s*:/i.exec(said)?.[1].toLowerCase();
    if (!nested) within = verdict ? indent.length : Infinity;
    if (verdict) found.push({ line: said.trim(), verdict, nested });
  }
  return found;
}
export const judgedIn = (body) => judged(sectionText(body ?? '', 'Criteria'));

/** Everything wrong with a PR's title and description for its kind. An empty list passes. */
export function descriptionProblems({ title, body, kind, docsOnly, policy }) {
  const problems = [];
  const text = withoutCode(body ?? '');

  if (kind.titlePattern) {
    if (!new RegExp(kind.titlePattern).test(title)) {
      const help = kind.titlePattern === policy.title.pattern ? policy.title.help : `a match for ${kind.titlePattern}`;
      problems.push(`The title must be ${help}.`);
    }
    if (title.length > policy.title.max) problems.push(`The title is ${title.length} characters; the limit is ${policy.title.max}.`);
    if (title.endsWith('.')) problems.push('Drop the period at the end of the title.');
  }

  const required = kind.sections.filter((heading) => !(docsOnly && sameHeading(heading, 'Testing')));
  if (required.length > 0) {
    const present = sections(body ?? '');
    for (const heading of required) {
      const section = present.find((candidate) => sameHeading(candidate.heading, heading));
      if (!section) problems.push(`Add a "## ${heading}" section.`);
      else if (withoutComments(section.text).trim() === '') {
        problems.push(`"## ${heading}" is empty.${sameHeading(heading, 'For the owner') ? ' Write "None." if nothing needs the owner.' : ''}`);
      }
    }
    if (present.length > 0 && present.some((s) => sameHeading(s.heading, required[0])) && !sameHeading(present[0].heading, required[0])) {
      problems.push(`Move "## ${required[0]}" to the top: lists and notifications show only the start.`);
    }
    if (text.includes('<!--')) problems.push("Delete the template's guidance comments.");
  }

  if (/\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?\s+#(?!\d)/i.test(withoutComments(text))) problems.push('"Closes #" names no issue: add the number or delete the line.');
  if (/^[^:]*!:/.test(title) && !/^BREAKING CHANGE: \S/m.test(text)) {
    problems.push('The title marks a breaking change (!): add a "BREAKING CHANGE: ..." line that says what must change.');
  }
  if (kind.name === 'final' && closedIssues(body ?? '').length === 0) {
    problems.push("List a `Closes #N` line for the plan and every sub-issue: GitHub didn't close them when their PRs merged into the integration branch.");
  }
  return problems;
}
