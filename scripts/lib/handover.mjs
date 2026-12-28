// Reads a handover, in the form the `handover` skill gives, to answer one question: is only the merge
// left? Whatever it can't read as a yes is a no, because a needless session costs less than merging
// half the work. That session settles it with a comment that says `Status: finished`.
import { judged } from './description.mjs';

/** The form's headings, as the skill words them or cut to their first word. Other words before a colon are an answer. */
const HEADING = new RegExp(
  `^\\*\\*(?:${[
    "criteria,\\*\\* every one, in the issue['’]s order:",
    "rules\\*\\* of the design that the work breaks, or that you haven['’]t checked it against:",
    'left,\\*\\* in order(?:, starting with the next command)?:',
    '(?:criteria|rules|left|not on the branch):\\*\\*',
  ].join('|')})\\s*`,
  'i',
);
const NOTHING = /^[-*+\s\d.)]*(?:(?:none|nothing|n\/a)(?: (?:broken|left|known|found))?)?\.?\**$/i;
const TITLE = /^#{1,6}\s+(?:handover|handing over)\b[^:.]*$/i;
const STATUS = /^\W*status:\W*handed over\W*$/i;
const SIGNATURE = /^(?:-{3,}|[\W_]*generated (?:by|with)\b.*|https:\/\/\S+)$/iu;
const BRANCH = /^\*\*branch:\*\*\s*`[^`]+`\s+at\s+`([0-9a-f]{7,40})`(?:,\s*into\s+`[^`]+`)?\.?(?:\s*\[?PR #\d+(?:\]\(\S+\))?\.?)?$/i;
const RUN = /^\*\*last full test run:\*\*\s*(.*)$/i;
const MET = /^(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?\**met\**\s*:/i;
/** What turns a criterion said to be met into one that isn't. */
const SHORT_OF_IT = /\bexcept\b|\b(?:not|never) (?:yet|met|checked|run|tested|pushed|written|done)\b|\byet to\b|\bstill (?:has|have|needs?|to be)\b|\bto ?do\b/i;

/** Whether a test run is said to have passed whole. None at all will do, because the gate runs the checks itself. */
function passed(run) {
  if (NOTHING.test(run)) return true;
  const said = run.replace(/`[^`]*`/g, '').replace(/\b(?:0|no) (?:fail(?:ed|ures?|ing)?|errors?)\b|\bfail(?:ed|ures?)?:? 0\b|\b\d+ skipped\b/gi, '');
  return /\bpass(?:ed|es)?\b/i.test(said) && !/\b(?:fail\w*|errors?|skip\w*|not|never|but|except|until|unless|only)\b|n['’]t\b/i.test(said);
}

/** Whether a handover written at commit `head` says that every one of `criteria` is met and nothing is left. */
export function onlyMergeLeft(text, { head, criteria }) {
  const lines = text.split(/\r?\n/);
  const end = lines.findLastIndex((line) => STATUS.test(line));
  if (end < 0 || judged(text).filter(({ nested }) => !nested).length < criteria) return false;
  let atHead = false;
  let underMet = false;
  const settled = lines.slice(0, end).every((line) => {
    // What is indented under a criterion is what shows it.
    if (underMet && /^\s+\S/.test(line)) return !SHORT_OF_IT.test(line);
    const said = line.trim().replace(HEADING, '');
    if (said === '') return true;
    underMet = MET.test(said);
    if (underMet) return !SHORT_OF_IT.test(said);
    const commit = BRANCH.exec(said)?.[1];
    if (commit) atHead = head.startsWith(commit.toLowerCase());
    const run = RUN.exec(said)?.[1];
    return commit ? atHead : run === undefined ? NOTHING.test(said) || TITLE.test(said) : passed(run);
  });
  return settled && atHead && lines.slice(end + 1).every((line) => line.trim() === '' || SIGNATURE.test(line.trim()));
}
