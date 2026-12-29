// What must hold for the kit to load on every platform it is installed on.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, symlinkSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { DEFAULT_LEVEL, EFFORTS, LEVELS, MAX_REVISE, TYPES } from '../scripts/lib/flow.mjs';
import { kindsTable, resolvePolicy } from '../scripts/lib/policy.mjs';
import { DEFAULT_SPEED, SPEEDS } from '../scripts/lib/speed.mjs';
import { KIT, tempFolder } from './helpers.mjs';

const read = (path) => readFileSync(join(KIT, path), 'utf8');
const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: KIT, encoding: 'utf8' })
  .split('\n')
  .filter((path) => path && existsSync(join(KIT, path)));
const skills = readdirSync(join(KIT, 'skills'));

function checkScalar(path, key, value) {
  // YAML ends an unquoted value at " #" and rejects ": ", which once cut a skill's description short.
  const quoted = /^'(?:[^']|'')*'$|^"(?:[^"\\]|\\.)*"$/.test(value);
  assert.ok(quoted || !/ #|: |^[&*!|>%@`'"[{]/.test(value), `${path}: quote the value of "${key}"`);
  return value;
}

/** Frontmatter of the simple kind the kit uses: one `key: value` per line, or `key:` with `  - item` lines. */
function frontmatter(path) {
  const block = /^---\n([\s\S]*?)\n---\n/.exec(read(path))?.[1];
  assert.ok(block, `${path} has no frontmatter`);
  const data = {};
  let listKey = null;
  for (const line of block.split('\n')) {
    const item = /^  - (.+)$/.exec(line);
    if (item && listKey) {
      data[listKey].push(checkScalar(path, listKey, item[1]));
      continue;
    }
    listKey = null;
    const listStart = /^([\w-]+):$/.exec(line);
    if (listStart) {
      listKey = listStart[1];
      data[listKey] = [];
      continue;
    }
    const [, key, value] = /^([\w-]+): (.+)$/.exec(line) ?? assert.fail(`${path}: "${line}" is not "key: value" on one line`);
    data[key] = checkScalar(path, key, value);
  }
  return data;
}

describe('skills', () => {
  for (const name of skills) {
    it(`${name} loads on every platform`, () => {
      const path = `skills/${name}/SKILL.md`;
      const { name: declared, description } = frontmatter(path);
      assert.equal(declared, name);
      assert.equal(typeof description, 'string');
      assert.ok(description.length <= 1024, `the description is ${description.length} characters`);
      // Calls that exist on one platform alone belong in references/.
      assert.doesNotMatch(
        read(path),
        /create_session|send_later|send_message|subscribe_pr_activity|SendUserFile|AskUserQuestion|\$\{CLAUDE_|invoke_subagent|manage_subagents|define_subagent|ask_question|update_steps|update_focus|\$\{PLUGIN_ROOT\}|\$\{PLUGIN_DATA\}/,
      );
    });
  }

  it('reach the command line through a linked folder, as used by agents that link skills', (t) => {
    const folder = tempFolder(t);
    for (const name of skills.filter((skill) => existsSync(join(KIT, 'skills', skill, 'scripts/kit.mjs')))) {
      symlinkSync(join(KIT, 'skills', name), join(folder, name), 'junction');
      assert.match(execFileSync(process.execPath, [join(folder, name, 'scripts/kit.mjs'), '--help'], { encoding: 'utf8' }), /Usage: kit/, name);
    }
  });

  it('that call kit have the script beside them, and name real commands', () => {
    const help = execFileSync(process.execPath, [join(KIT, 'scripts/kit.mjs'), '--help'], { encoding: 'utf8' });
    const commands = [...help.matchAll(/^ {2}([a-z-]+)/gm)].map((match) => match[1]);
    for (const path of files.filter((file) => /^(skills|docs|README|AGENTS)/.test(file) && /\.(md|tmpl)$/.test(file))) {
      for (const [, command] of read(path).matchAll(/`kit ([a-z-]+)/g)) {
        assert.ok(commands.includes(command), `${path} names \`kit ${command}\``);
        if (basename(path) === 'SKILL.md') assert.ok(existsSync(join(KIT, dirname(path), 'scripts/kit.mjs')), `${path} has no scripts/kit.mjs`);
      }
    }
  });
});

describe('the plugin', () => {
  const plugin = JSON.parse(read('.claude-plugin/plugin.json'));
  const antigravity = JSON.parse(read('.antigravity-plugin/plugin.json'));
  const marketplace = JSON.parse(read('.claude-plugin/marketplace.json'));

  it('has no top-level bin/, which claude.ai refuses, and no version, which would hold installs back', () => {
    assert.equal(existsSync(join(KIT, 'bin')), false);
    assert.equal('version' in plugin, false);
    assert.equal('version' in antigravity, false);
    assert.equal(antigravity.name, plugin.name);
    assert.match(antigravity.name, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  });
  it('is listed in the marketplace under its own name, and every old name leads to it', () => {
    assert.deepEqual(marketplace.plugins.map((entry) => entry.name), [plugin.name]);
    for (const target of Object.values(marketplace.renames)) assert.equal(target, plugin.name);
  });
  it('registers hooks that exist', () => {
    for (const [, path] of read('hooks/hooks.json').matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/([^"\\]+)/g)) assert.ok(existsSync(join(KIT, path)), path);
    const rootHooks = JSON.parse(read('hooks.json'));
    const group = rootHooks[antigravity.name];
    assert.ok(group && typeof group === 'object');
    for (const eventName of ['SessionStart', 'PreInvocation', 'Stop']) {
      assert.ok(Array.isArray(group[eventName]) && group[eventName].length > 0, `hooks.json ${eventName} must be a non-empty flat array`);
      for (const handler of group[eventName]) {
        assert.equal(typeof handler.command, 'string');
        assert.equal('matcher' in handler, false);
        assert.equal('hooks' in handler, false);
        for (const [, path] of handler.command.matchAll(/(?:^|\s)\.\/([^\s"']+)/g)) assert.ok(existsSync(join(KIT, path)), path);
      }
    }
  });
  it('has subagents with a name, a model family and a description', () => {
    assert.ok(Array.isArray(plugin.agents) && plugin.agents.length > 0);
    for (const rel of plugin.agents) {
      const path = rel.replace(/^\.\//, '');
      assert.ok(existsSync(join(KIT, path)), rel);
      const agent = frontmatter(path);
      assert.equal(agent.name, basename(path, '.md'));
      assert.equal(typeof agent.description, 'string');
      assert.equal(typeof agent.tools, 'string');
      assert.match(agent.model, /^(haiku|sonnet|opus)$/);
    }
    const topAgents = readdirSync(join(KIT, 'agents'), { withFileTypes: true }).filter((entry) => entry.isFile() && entry.name.endsWith('.md'));
    assert.ok(topAgents.length > 0);
    for (const entry of topAgents) {
      const agent = frontmatter(`agents/${entry.name}`);
      assert.equal(agent.name, basename(entry.name, '.md'));
      assert.equal(typeof agent.description, 'string');
      assert.match(agent.model, /^(inherit|flash_lite|flash|pro)$/);
      assert.equal(agent.mainAgent, 'false');
      assert.equal(agent.subagent, 'true');
      assert.ok(Array.isArray(agent.tools) && agent.tools.length > 0);
      for (const tool of agent.tools) assert.doesNotMatch(tool, /^(Read|Grep|Glob|Bash|Edit|Write|Agent)$/);
    }
  });
  it('holds agent instructions at the root only, because a session that reads a nested one obeys it', () => {
    const nested = files.filter((path) => /\/(AGENTS|CLAUDE|GEMINI)\.md$|\/\.(claude|agents|gemini)\//.test(path));
    assert.deepEqual(nested, []);
  });
});

it('the project template keeps AGENTS.md under 100 lines', () => {
  assert.ok(read('skills/adopt/template/AGENTS.md.tmpl').split('\n').length <= 100);
});

it('what is written twice says the same', () => {
  assert.equal(/<!-- kinds -->\n([\s\S]*?)\n<!-- \/kinds -->/.exec(read('docs/process.md'))[1], kindsTable(resolvePolicy()), "docs/process.md: paste in `kit policy`'s table for the defaults");
  assert.equal(read('.github/pull_request_template.md'), read('skills/adopt/template/dot-github/pull_request_template.md'), 'the PR template');
  assert.ok(read('AGENTS.md').includes(`\`${resolvePolicy(JSON.parse(read('.agents/kit.json'))).checks[0]}\``), 'the check command');
});

it("a flow's types, agents and limits are the same in the code, the docs and the schema", () => {
  const code = (value) => (value ? `\`${value}\`` : 'none');
  const rows = Object.entries(TYPES).map(([type, { about, skill, model, effort }]) => `| \`${type}\` | ${about} | ${code(skill)} | ${code(model)} | ${code(effort)} |`);
  assert.deepEqual(/<!-- types -->\n([\s\S]*?)\n<!-- \/types -->/.exec(read('docs/flow.md'))[1].split('\n').slice(2), rows);
  const levels = Object.entries(LEVELS).map(([level, { suits, readings, revise, recheck, effort }]) => `| \`${level}\` | ${suits} | ${readings} session${readings > 1 ? 's' : ''} | ${revise}${readings > 1 ? ' after each reading' : ''} | ${recheck ? 'yes' : 'no'} | \`${effort}\` |`);
  assert.deepEqual(/<!-- levels -->\n([\s\S]*?)\n<!-- \/levels -->/.exec(read('docs/process.md'))[1].split('\n').slice(2), levels);
  const { reviewLevel } = JSON.parse(read('docs/policy.schema.json')).properties;
  assert.deepEqual([reviewLevel.enum, reviewLevel.default], [Object.keys(LEVELS), DEFAULT_LEVEL]);
  assert.ok(read('docs/policy.md').includes(`| \`reviewLevel\` | \`${DEFAULT_LEVEL}\` |`));
  const { buildSpeed } = JSON.parse(read('docs/policy.schema.json')).properties;
  assert.deepEqual([buildSpeed.enum, buildSpeed.default], [Object.keys(SPEEDS), DEFAULT_SPEED]);
  assert.ok(read('docs/policy.md').includes(`| \`buildSpeed\` | \`${DEFAULT_SPEED}\` |`));
  const [header, , suits] = /<!-- speeds -->\n([\s\S]*?)\n<!-- \/speeds -->/.exec(read('docs/process.md'))[1].split('\n');
  assert.deepEqual([header, suits], [`| | ${Object.keys(SPEEDS).map(code).join(' | ')} |`, `| Suits | ${Object.values(SPEEDS).map((speed) => speed.suits).join(' | ')} |`]);
  assert.equal(TYPES.review.effort, LEVELS[DEFAULT_LEVEL].effort);
  for (const level of Object.keys(LEVELS)) assert.ok(read('skills/review-build/SKILL.md').includes(`- **\`${level}\`:**`), level);
  const { type, effort, level, revise } = JSON.parse(read('docs/flow.schema.json')).properties.sessions.additionalProperties.properties;
  assert.deepEqual([type.enum, effort.enum, level.enum, revise.maximum], [Object.keys(TYPES), EFFORTS, Object.keys(LEVELS), MAX_REVISE]);
  for (const [role, { model, effort: usual }] of [['Worker', TYPES.build], ['Reviewer', TYPES.review]]) {
    assert.ok(read('skills/sentinel/references/claude-code.md').includes(`| ${role} | \`${model}\` | \`${usual}\` |`), role);
  }
});

it('no file names a model version', () => {
  const versioned = files.filter((path) => !path.startsWith('reports/') && !path.startsWith('tests/') && /claude-(opus|sonnet|haiku|fable)-\d|gemini-\d|gpt-\d/.test(read(path)));
  assert.deepEqual(versioned, []);
});

it('reports/ holds only reports, because it ships with every install, and its README lists each', () => {
  const reports = files.filter((path) => path.startsWith('reports/') && existsSync(join(KIT, path)));
  assert.deepEqual(reports.filter((path) => !/^reports\/[^/]+\.md$/.test(path)), [], 'data goes in the history: see reports/README.md');
  const index = read('reports/README.md');
  for (const name of reports.map((path) => basename(path)).filter((name) => name !== 'README.md')) assert.ok(index.includes(`](${name})`), name);
});

it('every relative link leads to a file', () => {
  const broken = [];
  for (const path of files.filter((file) => file.endsWith('.md') && !file.startsWith('skills/adopt/template/'))) {
    const text = read(path).replace(/^```[\s\S]*?^```/gm, '').replace(/`[^`\n]*`/g, '');
    for (const [, target] of text.matchAll(/\]\((?!https?:|#|mailto:)([^)#\s]+)/g)) {
      if (!existsSync(join(KIT, dirname(path), decodeURIComponent(target)))) broken.push(`${path} -> ${target}`);
    }
  }
  assert.deepEqual(broken, []);
});

it('stamps the same kit through a linked skill, including from its logical working directory', (t) => {
  const folder = tempFolder(t);
  symlinkSync(join(KIT, 'skills/check'), join(folder, 'linked check'), 'junction');
  const stamp = execFileSync(process.execPath, [join(KIT, 'skills/check/scripts/stamp.mjs')], { encoding: 'utf8' });
  assert.match(stamp, /^agent-kit loaded, stamp [a-f0-9]{8}\n$/);
  assert.equal(execFileSync('bash', ['-c', 'cd "linked check" && bash scripts/stamp.sh'], { cwd: folder, encoding: 'utf8' }), stamp);
});
