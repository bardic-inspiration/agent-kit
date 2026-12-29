# The policy file

`.agents/kit.json` says what kinds of PR a repo has, how each merges and which checks it runs. The kit's commands, workflows, hooks and GitHub rulesets all read it, so a rule is changed in one place. It holds only what differs from the defaults, and an empty object is a valid policy. `kit policy` prints the result.

## Keys

| Key | Default | Means |
|---|---|---|
| `setup` | none | Commands that prepare a fresh checkout, such as `npm ci`. Run by `kit gate` and on [startup](process.md#session-hooks) when needed. Antigravity Remote Agents natively runs `<repo>/.agents/environment.json` (adoption template sync tracked in `#7`). |
| `checks` | none | The full gate, run by `kit verify` and `kit gate`. |
| `docsChecks` | none | What a docs-only change runs in place of `checks`. |
| `quickChecks` | none | Fast commands, such as a typecheck. The Stop hook checks changed code and requests a correction on failure. |
| `docs` | `{ "paths": ["**/*.md"], "except": [] }` | Which paths count as documentation. Except any that a test or build reads. |
| `groups` | none | Named sets of paths. CI gets the names a PR touches, to choose jobs by. |
| `title` | Conventional Commits, 72 characters | The title's `pattern`, a `help` line for when it doesn't match, and its `max` length. |
| `requiredChecks` | none | Check names GitHub must see pass before a merge. |
| `checksInCI` | none | Names of the GitHub checks that together run all of `checks`. Once they have passed on a commit that holds the base's tip, `kit gate` doesn't run `checks` again. It still runs `docsChecks` and a kind's own checks. Leave it out if CI runs only a sample. |
| `generated` | none | Files that a command writes: their `paths`, and the `rebuild` command that writes them. See [Generated files](#generated-files). |
| `reviewLevel` | `standard` | How hard builds are reviewed: `light`, `standard` or `thorough`. A plan can say otherwise. See [Review levels](process.md#review-levels). |
| `buildSpeed` | `normal` | How builds trade tokens for time: `normal` or `fast`. A plan can say otherwise. See [Build speed](process.md#build-speed). |
| `strictChecks` | `true` | Whether a branch must be up to date with `main` to merge. |
| `budget` | `500000` | Upper limit for worker and reviewer context. Hand over earlier for smaller windows or early compaction. |
| `orchestratorBudget` | `300000` | The same for an orchestrator, which reads its whole context again each time it wakes. |
| `cleanup` | `spike/**` and `**/*-screenshots`, 14 days | Throwaway branches to delete once their PRs are closed and they are that old. |
| `defaultBranch` | `main` | |
| `kinds` | see [Kinds of PR](process.md#kinds-of-pr) | Changes to the built-in kinds, and a repo's own. |

A command can be one string or a list. Branches and paths are globs: `*` stops at a slash and `**` doesn't.

## Kinds

A key that names a built-in kind changes it; any other adds one, tried before `final` and the kinds below it. The first match wins.

| Key | Means |
|---|---|
| `head`, `title` | Branch globs, and regular expressions for titles. Either one marks the kind, because some platforms assign the branch name. |
| `base` | Branches it targets. A new kind targets the default branch unless this says otherwise. |
| `merge` | `merge`, `squash`, `rebase` or `never`. |
| `agentMerge` | Whether `kit gate --merge` may merge it. On for `step` alone. |
| `sections` | Headings the description needs, the first at the top. |
| `titlePattern` | A title pattern for this kind; `null` accepts any. |
| `paths` | The only paths it may change. |
| `checks` | Commands in place of the policy's. |

A repo with a content lane, whose dev PRs merge themselves:

```json
{
  "setup": "npm ci",
  "checks": ["npm run check", "npm test", "npm run validate", "npm run build"],
  "docsChecks": "npm run links",
  "docs": { "except": ["docs/routines.md", "ATTRIBUTION.md"] },
  "title": { "pattern": "^[a-z][a-z0-9 ,/-]*: \\S", "help": "<area>: <summary>" },
  "groups": { "content": ["content/**", "assets/images/**"] },
  "requiredChecks": ["validate", "kit / pr"],
  "kinds": {
    "content": {
      "about": "Entries and art",
      "head": ["gen/*", "revise/*", "manual/*"],
      "paths": ["content/**", "assets/images/**", "ATTRIBUTION.md"],
      "titlePattern": "^(Add|Revise) ",
      "sections": ["Entries", "Warnings", "Self-review"],
      "checks": ["npm run validate", "npm test", "npm run build"]
    },
    "standalone": { "agentMerge": true }
  }
}
```

## Generated files

A file that every change rewrites, such as recorded output, conflicts whenever two PRs are open at once. Name such files and the command that writes them:

```json
{ "generated": { "paths": ["data/**"], "rebuild": "npm run record" } }
```

When a step PR conflicts with its base in these files alone, `kit gate --merge` merges the base, runs `setup` and `rebuild`, and pushes the merge to the PR's branch. Its checks run again, and the next gate merges it. `rebuild` must write the files from the sources alone. The gate runs it from each side's copy and pushes only if both give the same: a file it leaves alone, or brings up to date from what is there as a lock file is, would lose one side's change, so that conflict goes to a session. Turn off any cache that `rebuild` keeps, because a second run that replays the first would match it.

`kit claims` leaves these files out, and `kit final-pr` counts their lines apart.

## In CI

[`skills/adopt/template/dot-github/workflows/`](../skills/adopt/template/dot-github/workflows/) has the three files a repo needs, each a few lines that call this repo's workflows:

| Workflow | Does |
|---|---|
| `check-pr.yml` | Fails a PR whose title, description or paths break the policy, and every spike. |
| `classify.yml` | Gives the caller `kind`, `docs-only` and `groups` to choose jobs by. |
| `housekeeping.yml` | Closes the issues of a PR merged into an integration branch; deletes old throwaway branches. |

They run the kit at the version of the workflow called, so `@main` is always current and a tag or commit pins it.

## GitHub rules

`kit rulesets check` compares GitHub with the policy, `show` prints what GitHub should hold, and `apply` sets it. `script` prints a shell script that does what `apply` does with `gh` alone, to run where the kit isn't installed. Setting the rules needs admin rights and changes the repository for everyone:

- **The default branch** can't be deleted or force-pushed, takes PRs only, by the methods the policy gives its kinds, with `requiredChecks` green.
- **`integration/*`** can't be force-pushed. The merge method isn't enforced there, because that rule also blocks the direct push that brings `main` in. `kit gate --merge` passes the method.
- **The repository** allows only the methods some kind uses, and takes commit messages from the PR's title and description.
