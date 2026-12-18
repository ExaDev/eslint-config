# Markdown and agent skills

Required Markdown headings, and the rules for agent skills and Claude Code plugin marketplaces.

## Required Markdown headings

A documentation convention such as "every skill file has a `## Usage` heading" is otherwise enforced by a remark pipeline or by nothing. `@eslint/markdown` lets an ESLint rule visit the same heading nodes, so the check runs in the same lint as everything else. `markdownHeadingsConfig` (or `exadevConfig({ markdownHeadings })`) wires `exadev/markdown-required-heading` onto the Markdown files you name:

```ts
import { defineConfig } from 'eslint/config';
import { exadevConfig, markdownHeadingsConfig } from '@exadev/eslint-config';

export default defineConfig(
  ...exadevConfig(),
  ...markdownHeadingsConfig({
    files: ['skills/**/SKILL.md'],
    headings: [
      { depth: 2, text: 'Usage' },
      { depth: 2, text: 'Gotchas' },
    ],
  }),
);
```

The preset needs `@eslint/markdown`, an optional peer (`pnpm add -D @eslint/markdown`), and throws with the install command when it cannot be resolved. It registers the plugin under `markdown` and sets the language to `markdown/gfm`. `files` follows the [file glob form](./file-level-rules.md#file-level-rules) with a leading `!` excluding. Whether ESLint lints `**/*.md` at all is a repository-wide decision the preset cannot make: a `.gitignore`-derived or other `ignores` entry that hides those files still hides them.

Each entry is a `depth` from 1 to 6 (`#` to `######`) and the `text` of the heading. A document is missing an entry unless some heading of that depth has that text once the heading is flattened from its inline children and read the way a renderer shows it: emphasis, strong, links and code spans contribute their text, an image its alternative text, a hard break a space, and raw inline HTML nothing. The text is trimmed and each run of whitespace collapses to one space, on both sides, so a two-line Setext heading equals its one-line spelling. Matching is otherwise exact, case included. A heading anywhere in the document counts, inside a blockquote or a list as well. Each missing entry is reported once, at the top of the file, after the whole document has been read.

The entries are a list rather than a single `{ depth, text }` because flat config replaces a rule's options when a later block sets the same rule for the same files, so a second required heading could not be added by enabling the rule again.

Frontmatter is parsed as a node of its own (`yaml` by default, or `frontmatter: 'toml'` or `'json'`). Without that, a leading `---` block is read as a thematic break followed by a Setext heading made of the block's first line, which could satisfy or spoil a check; the preset always sets it. A repository that wires the rule by hand sets `languageOptions: { frontmatter: 'yaml' }` on its own block for the same reason. A SKILL.md is always YAML, so when `frontmatter` is `'toml'` or `'json'` and `files` also selects SKILL.md files, the agent skills blocks must come later than this one (`exadevConfig()` orders them so; with the standalone `agentSkillsConfig()`, spread it after `markdownHeadingsConfig()`), because flat config takes the later block's frontmatter format. The frontmatter is never treated as a heading, so `title: Usage` does not satisfy a required `Usage`.

## Agent skills and plugin marketplaces

A repository that publishes agent skills, or a Claude Code plugin marketplace, depends on conventions that its tools enforce by silently ignoring what breaks them. The [skills CLI](https://github.com/vercel-labs/skills) ([latest archived copy](https://web.archive.org/web/https://github.com/vercel-labs/skills)) drops every skill whose `name` is already taken and skips a marketplace entry whose `source` does not start with `./`, and Claude Code prefers a plugin's own `version` over its marketplace entry's. None of these is an error anywhere, so a skill or plugin just goes missing or announces the wrong release. `agentSkillsConfig` (or `exadevConfig({ agentSkills })`) lints the files involved with four rules:

```ts
import { defineConfig } from 'eslint/config';
import { agentSkillsConfig, exadevConfig } from '@exadev/eslint-config';

export default defineConfig(
  ...exadevConfig({ agentSkills: false }),
  ...agentSkillsConfig({
    skillFiles: ['skills/*/SKILL.md', 'plugins/*/skills/*/SKILL.md', '!plugins/legacy/**'],
    pluginFiles: ['plugins/*/.claude-plugin/plugin.json'],
  }),
);
```

`agentSkills: false` is part of the example. In a repository with a skills layout `exadevConfig()` detects it and adds the default-glob blocks itself, and flat config applies every block that selects a file, so a `!` exclusion in the later `agentSkillsConfig` block would not take back a rule the earlier block already applied to the excluded plugin.

The same object goes to `exadevConfig({ agentSkills: { ... } })`, which replaces the default globs instead of adding blocks beside them, so it needs no `agentSkills: false`. With no argument the defaults apply, and `exadevConfig()` needs no option at all in a repository that has a marketplace or a skills directory:

| Value | `options.agentSkills` |
| --- | --- |
| `true` | Force on with the default globs, throwing if `@eslint/markdown` or `@eslint/json` isn't resolvable |
| an options object | Force on, with the globs it gives in place of the defaults |
| `false` | Force off, always `[]`, no resolution attempted |
| `undefined` / omitted | Auto-detect (the default): on if the working directory has a `.claude-plugin/marketplace.json`, a `skills/<name>/SKILL.md` at its root or a `plugins/<plugin>/skills/<name>/SKILL.md`, using whichever of the two optional peers resolves; a symbolic link to a directory counts as that directory |

| Option | Default | Selects |
| --- | --- | --- |
| `skillFiles` | `**/skills/*/SKILL.md` | The SKILL.md files checked by `skill-frontmatter`, and the files `skill-name-unique` compares names across. |
| `marketplaceFiles` | `.claude-plugin/marketplace.json` | The marketplace manifests checked by `marketplace-manifest`. |
| `pluginFiles` | `**/.claude-plugin/plugin.json` | The plugin manifests checked by `plugin-manifest`. |

Each is a list of globs relative to ESLint's working directory, matched exactly as ESLint matches a config's `files` (see [file-level rules](./file-level-rules.md#file-level-rules): minimatch, with `dot: true`, a leading `!` excluding), so extglob, POSIX classes and braces mean here what they mean to ESLint and the duplicate check selects the files ESLint lints. A glob minimatch cannot compile is rejected when the option is read, naming the option and the glob. Whether ESLint lints these files at all stays a repository-wide decision: a `.gitignore`-derived or other `ignores` entry that hides them still hides them. SKILL.md files are linted under `markdown/gfm` with `frontmatter: 'yaml'`, so the frontmatter is a node of its own, and the manifests under `json/json`. `exadevConfig()` already canonicalises JSON (see [RFC 8785 canonical JSON formatting](./optional-features.md#rfc-8785-canonical-json-formatting)): `eslint --fix` rewrites the layout of `.claude-plugin/marketplace.json` and `plugin.json` to the pretty-printed form and sorts their keys under `json/sort-keys`. That is independent of these rules, which read the manifests by key and do not depend on key order. The rules need `@eslint/markdown` and `@eslint/json`, both optional peers (`pnpm add -D @eslint/markdown @eslint/json`); a forced feature throws with the install command when one is missing, and auto-detection builds the blocks whose peer resolves.

### Skills

`exadev/skill-frontmatter` requires a SKILL.md to start with YAML frontmatter that is a mapping and holds:

- `name`: a non-empty string equal to the name of the directory holding the SKILL.md, made of lower-case letters and digits (of any script, as the reference validator `skills-ref` accepts them) in hyphen-separated runs with no leading, trailing or doubled hyphen, within the length limit of the [Agent Skills specification](https://agentskills.io/specification) ([latest archived copy](https://web.archive.org/web/https://agentskills.io/specification)). The skills CLI skips a skill with no name, and a name that differs from the directory leaves one skill answering to two identifiers: the slash command Claude Code derives from the directory and the name other agents list. The name is stripped of surrounding whitespace first (a quoted `" a"` is `a`), and the name and the directory name are both compared after NFKC normalisation, as in the reference validator ([`skills-ref`](https://github.com/agentskills/agentskills/blob/main/skills-ref/src/skills_ref/validator.py), [latest archived copy](https://web.archive.org/web/https://github.com/agentskills/agentskills/blob/main/skills-ref/src/skills_ref/validator.py)), so a decomposed directory name such as macOS stores equals the composed name in the frontmatter, and the length counts code points of the normalised name.
- `description`: a string with text in it (an empty or whitespace-only one is reported) within the specification's length limit, counted on the value as written. Agents match it against the task and load every description into context up front.
- `metadata.internal`: a boolean when present, since `true` is the value the skills CLI reads to hide a skill.

The two limits are `MAX_SKILL_DESCRIPTION_LENGTH` and `MAX_SKILL_NAME_LENGTH` in [`src/rules/skill-frontmatter.ts`](../src/rules/skill-frontmatter.ts), counted in characters (code points). Every other key is accepted (`argument-hint`, `disable-model-invocation`, `allowed-tools`, `model`, `metadata` and whatever the specification adds next), and every problem is reported rather than the first. A file with no frontmatter, frontmatter that is not valid YAML (an alias with no anchor, such as `description: *Required*`, included), or frontmatter that is not a mapping is reported once, and never stops the other skills being linted.

`exadev/skill-name-unique` reports a skill whose name another SKILL.md in the repository also defines, naming the other paths. The skills CLI de-duplicates skills by name and silently drops all but one, so a copied SKILL.md whose name was never changed disappears from `skills add` with no error. The other files are found by scanning ESLint's working directory (skipping `node_modules` and `.git`) for the files `skillFiles` selects. Wildcards and `**` match a dot-prefixed directory such as `.agents` just as they do when ESLint selects the files to lint, so a duplicate is reported from both sides wherever the two copies sit. The file being linted is compared by its own text, not its copy on disk, and a file that is not on disk yet is compared like any other. A scanned file that resolves to the linted file through a symbolic link is the same skill, not a duplicate (a skill directory linked into a plugin), though the scan itself never follows a link. Names are compared trimmed of surrounding whitespace and otherwise exactly, as the skills CLI de-duplicates them: a quoted `" a"` and `a` are one name, while a fullwidth `\uff41` or a decomposed accent is another. A SKILL.md that declares no usable name is not counted, since `skill-frontmatter` already reports it. A directory the process is not permitted to list counts as empty, since ESLint lints nothing in it either; a SKILL.md the scan finds but cannot read is an error naming the file, because a duplicate could hide in it.

The scan runs once per working directory, file selection and ignore list for the life of the process, and is never invalidated. Its cache belongs to the rule, which every `ESLint` instance in the process shares, so a long-lived process such as an editor's language server, or a script that creates a new `ESLint` instance after editing skills, keeps comparing against the names it first read until the process restarts: a skill whose name was edited is still compared by its old name, and a skill added later is not seen. A cached path that no longer exists (a skill directory renamed or removed) is skipped rather than reported as a duplicate, and never makes the rule throw. ESLint's `--cache` adds to this: it keys on the linted file and the configuration only, so a SKILL.md whose own text has not changed is not linted again after another skill is added, renamed or removed. Delete the cache file after changing the set of skills; a cold cache is unaffected. This is the same limitation the [workspace architecture](./workspace-architecture.md#workspace-architecture) graph has, and it is deliberate: ESLint gives a rule no signal that a run has started, so detecting a change would mean rescanning the tree for every SKILL.md linted, and checking only the files already seen would miss a newly added copy and leave a staleness harder to predict than one stated plainly.

The scan counts only files ESLint lints, because a copy ESLint ignores could never be fixed from where the finding shows. A rule cannot ask ESLint what it ignores, so the rule takes an `ignores` option holding entries of a config's `ignores`, evaluated in order with the last entry that selects a path deciding it and `!` bringing a path back, an entry with a leading slash selecting nothing (as in ESLint, where such a pattern never matches a relative path), and an ignored directory is not entered. `exadevConfig()` passes the ignores it derives from `.gitignore` (see [Gitignore-derived ignores](./optional-features.md#gitignore-derived-ignores)), so a build copy such as `dist/skills/a/SKILL.md` is not a duplicate of `skills/a/SKILL.md`, and passes none when `gitignore` is off, since ESLint then lints that copy too. Ignores you write in your own config blocks, and everything under the standalone `agentSkillsConfig`, are not visible to the rule: exclude those directories with a `!` glob in `skillFiles` (`'!dist/**'`), which the scan applies as well as ESLint.

### Marketplaces and plugins

`exadev/marketplace-manifest` checks a Claude Code marketplace and the plugins it lists, reading the marketplace root as the directory that holds `.claude-plugin`:

- `name` and `owner.name` are non-empty strings, and `plugins` is an array of objects, each with a non-empty `name`, unique across the list, and a `source` that is a string or an object.
- An entry has no `version` key. Claude Code ignores a marketplace entry's version once the plugin's own `plugin.json` sets one, so the two silently disagree.
- An entry has no `skills` key. Claude Code scans a plugin's `skills/` directory by default, so declaring it lists each skill twice.
- A string `source` starts with `./`. The skills CLI skips every other form when it searches a marketplace for skills.
- The directory a local `source` names holds `.claude-plugin/plugin.json`, whose `name` equals the entry's, and no two entries name the same directory.
- Every directory directly under `plugins/` that holds a `.claude-plugin/plugin.json` is listed by some entry. A symbolic link to a directory counts as a directory here, so a plugin kept elsewhere and linked in is held to the same rule.

An object `source` (`github`, `git-subdir` and the like) points at another repository and is checked only for being an object. A sibling `plugin.json` or `package.json` is read as JSON with comments, trailing commas and a leading byte order mark allowed, as the other JSON-reading rules here read a file they do not lint, so a file an editor accepts is not reported for it. One that is not valid JSON at all is reported on the marketplace entry that lists it (`marketplace-manifest`) or on the manifest it sits beside (`plugin-manifest`), with the parse error, instead of aborting the run; its own lint reports the syntax error where it is linted.

`exadev/plugin-manifest` checks each plugin manifest:

- `name` equals the plugin directory's name, the directory holding `.claude-plugin`, since the marketplace entry, the `/<plugin>:<skill>` command prefix and the directory are read as one identifier. A plugin at ESLint's working directory, or in a directory that also holds a `.claude-plugin/marketplace.json` (the plugin a marketplace entry with source `./` names, wherever the marketplace sits), is exempt from the match, since that directory is the checkout or marketplace folder and is named by wherever it was cloned; its `name` need only be a non-empty string.
- There is no `skills` key, for the same double-scan reason as in the marketplace.
- When a `package.json` beside `.claude-plugin` declares a `version`, the manifest's `version` equals it, and both values are reported when they differ. A release tool bumps `package.json`, and Claude Code prefers the manifest's version, so a manifest left behind keeps announcing the old release.

The version check is the convention of marketplaces that release each plugin from its own `package.json`; a plugin with no `package.json` beside it is never asked for a version. Claude Code's own references are the authority for field names: [plugin manifest](https://code.claude.com/docs/en/plugins/manifest-reference) ([latest archived copy](https://web.archive.org/web/https://code.claude.com/docs/en/plugins/manifest-reference)) and [marketplace](https://code.claude.com/docs/en/plugins/marketplace-reference) ([latest archived copy](https://web.archive.org/web/https://code.claude.com/docs/en/plugins/marketplace-reference)).
