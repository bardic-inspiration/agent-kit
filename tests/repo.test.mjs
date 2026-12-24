// What must hold for the kit to load on every platform it is installed on.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, symlinkSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { EFFORTS, MAX_REVISE, TYPES } from '../scripts/lib/flow.mjs';
import { kindsTable, resolvePolicy } from '../scripts/lib/policy.mjs';
import { KIT, tempFolder } from './helpers.mjs';

const read = (path) => readFileSync(join(KIT, path), 'utf8');
const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: KIT, encoding: 'utf8' })
  .split('\n')
  .filter((path) => path && existsSync(join(KIT, path)));
const skills = readdirSync(join(KIT, 'skills'));

/** Frontmatter of the simple kind the kit uses: one `key: value` per line. */
function frontmatter(path) {
  const block = /^---\n([\s\S]*?)\n---\n/.exec(read(path))?.[1];
  assert.ok(block, `${path} has no frontmatter`);
  return Object.fromEntries(
    block.split('\n').map((line) => {
      const [, key, value] = /^([\w-]+): (.+)$/.exec(line) ?? assert.fail(`${path}: "${line}" is not "key: value" on one line`);
      // YAML ends an unquoted value at " #" and rejects ": ", which once cut a skill's description short.
      const quoted = /^'(?:[^']|'')*'$|^"(?:[^"\\]|\\.)*"$/.test(value);
      assert.ok(quoted || !/ #|: |^[&*!|>%@`'"[{]/.test(value), `${path}: quote the value of "${key}"`);
      return [key, value];
    }),
  );
}

describe('skills', () => {
  for (const name of skills) {
    it(`${name} loads on every platform`, () => {
      const path = `skills/${name}/SKILL.md`;
      const { name: declared, description } = frontmatter(path);
      assert.equal(declared, name);
      assert.ok(description.length <= 1024, `the description is ${description.length} characters`);
      // Calls that exist in Claude Code alone belong in references/claude-code.md.
      assert.doesNotMatch(read(path), /create_session|send_later|send_message|subscribe_pr_activity|SendUserFile|AskUserQuestion|\$\{CLAUDE_/);
    });
  }

  it('reach the command line through a linked folder, as used by Antigravity', (t) => {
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
  const marketplace = JSON.parse(read('.claude-plugin/marketplace.json'));

  it('has no top-level bin/, which claude.ai refuses, and no version, which would hold installs back', () => {
    assert.equal(existsSync(join(KIT, 'bin')), false);
    assert.equal('version' in plugin, false);
  });
  it('is listed in the marketplace under its own name, and every old name leads to it', () => {
    assert.deepEqual(marketplace.plugins.map((entry) => entry.name), [plugin.name]);
    for (const target of Object.values(marketplace.renames)) assert.equal(target, plugin.name);
  });
  it('registers hooks that exist', () => {
    for (const [, path] of read('hooks/hooks.json').matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/([^"\\]+)/g)) assert.ok(existsSync(join(KIT, path)), path);
  });
  it('has subagents with a name, a model family and a description', () => {
    for (const file of readdirSync(join(KIT, 'agents'))) {
      const agent = frontmatter(`agents/${file}`);
      assert.equal(agent.name, basename(file, '.md'));
      assert.match(agent.model, /^(haiku|sonnet|opus)$/);
    }
  });
  it('holds agent instructions at the root only, because a session that reads a nested one obeys it', () => {
    const nested = files.filter((path) => /\/(AGENTS|CLAUDE)\.md$|\/\.(claude|agents)\//.test(path));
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
  const { type, effort, revise } = JSON.parse(read('docs/flow.schema.json')).properties.sessions.additionalProperties.properties;
  assert.deepEqual([type.enum, effort.enum, revise.maximum], [Object.keys(TYPES), EFFORTS, MAX_REVISE]);
  for (const [role, { model, effort: usual }] of [['Worker', TYPES.build], ['Reviewer', TYPES.review]]) {
    assert.ok(read('skills/sentinel/references/claude-code.md').includes(`| ${role} | \`${model}\` | \`${usual}\` |`), role);
  }
});

it('no file names a model version', () => {
  const versioned = files.filter((path) => !path.startsWith('reports/') && !path.startsWith('tests/') && /claude-(opus|sonnet|haiku|fable)-\d/.test(read(path)));
  assert.deepEqual(versioned, []);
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
