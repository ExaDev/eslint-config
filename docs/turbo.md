# Turbo

Rules that keep a repository using turbo honest about what turbo runs.

These rules keep a repository that uses [turbo](https://turborepo.dev) honest about what turbo actually runs. Turbo skips a task silently when no package has a script of that name, restores only a task's log when `outputs` is missing, and caches a task under a hash taken before the task runs; none of that shows up as an error. They share one options object, `TurboOptions`, and all are off unless the `turbo` option is given, since only a repository can say it uses turbo. Enable them through `exadevConfig({ turbo })` or the standalone `turboConfig(options)`, which returns the blocks to spread into `defineConfig(...)`:

```ts
// eslint.config.ts
import { defineConfig } from 'eslint/config';
import { turboConfig } from '@exadev/eslint-config';

export default defineConfig(
  // ...your own config...
  ...turboConfig(),
);
```

A `turbo.json` value of the wrong type (a `dependsOn` that is not a list of strings, a `tasks` that is not an object) throws an error naming the file and the value, since reading it as absent would misreport the task with no hint of the cause.

Both need `@eslint/json` resolvable, the same optional peer the other JSON rules use. `turbo.json` is linted as JSONC because turbo accepts comments there. Every rule does nothing in a `package.json` that belongs to no turbo repository, that is, one with no `turbo.json` that does not `extends` another at or above it (the nearest one in a workspace root wins, so a package configuration that forgot `extends` is not mistaken for the root).

## Options

| Field | Meaning |
| --- | --- |
| `root` | The repository root. Defaults to the nearest ancestor holding a root `turbo.json`. |
| `packages` | Workspace package globs, in the dialect of the [workspace architecture](./workspace-architecture.md#workspace-architecture) `packages` option. Defaults to `pnpm-workspace.yaml`'s `packages`, then `package.json`'s `workspaces`. A repository declaring neither is a single package. An empty `packages: []` in `pnpm-workspace.yaml`, the usual way to give turbo a root in a single-package repository, is read as no members. |
| `prefix` | What marks a script as the implementation of a task. Defaults to `_`. |
| `delegate` | The command a public script uses: `'turbo run'` (default) or `'turbo'`. |
| `exemptTasks` | Task names the checks skip, applied to script names as well as task keys, so it also exempts a script from `turbo-script-convention`, `turbo-script-has-task` and `no-fix-in-cached-task-script`. A name exempts the task in every form: `lint` covers `lint`, `//#lint` and `web#lint`. |
| `requireEmptyOutputs` | Also require `outputs` on graph-only and uncached tasks. |
| `fixFlags` | The flags `no-fix-in-cached-task-script` looks for, compared as whole words. Defaults to `--fix` and `--write`; a short form such as `-w` is not included by default, since it also means `--watch` or `--workspace-root` in other tools, so add it here where it means write. |
| `requireInputs` | Enables [`turbo-task-inputs`](#cached-tasks-declare-inputs). |
| `requireMatchingInputs` | Enables [`turbo-task-inputs-match-files`](#input-globs-match-tracked-files). |
| `requireWriterOutputs` | Enables [`turbo-task-writer-outputs`](#writers-list-their-outputs). |
| `writerTasks` | Task name to the reason it writes files although no command line shows it (`generate` writing from inside a program). `turbo-task-writer-outputs` treats each as a writer. The reason is required. |
| `requireTurboInvocation` | Enables [`turbo-scripts-run-through-turbo`](#hooks-and-workflows-run-through-turbo). |
| `bareScripts` | Script name to the reason a hook or workflow may run it without turbo (it reads the commit range, or the staged files). The reason is required, and an entry that nothing runs is reported. |
| `toolConfigs` | Tool command word to the config file globs it reads, for [`turbo-task-config-inputs`](#cached-tasks-include-their-tool-configs). Defaults to `eslint` with `eslint.config.*`, `tsc` with `tsconfig*.json` and `vitest` with `vitest.config.*`. A tool you give replaces its default; an empty list stops checking that tool. |
| `taskGraph` | `{ task, dependsOn }[]`. The [`dependsOn` edges](#required-dependson-edges) each named task must have. Nothing is required by default. |
| `hygiene` | `{ schemaHosts?, requireCiPassThrough?, aggregateTask? }`. See [turbo.json hygiene](#turbojson-hygiene). |
| `boundaries` | `{ aggregateScript?, groups?, allowIgnore? }`. Giving it at all enables the [`turbo boundaries`](#turbo-boundaries) rules. |

## Scripts delegate to underscore tasks

Repositories that use turbo tend to keep the real commands in underscore-prefixed scripts (`_lint`, `_typecheck`, `_test`, `_build`) and expose thin public scripts that delegate (`"lint": "turbo run _lint"`). `turbo-script-convention` checks that the convention holds. In the root package every prefixed script needs a public script of the same name without the prefix, and that script must be the delegating command followed by nothing but flags (`turbo run _lint --force` passes; `eslint .`, `tsc --noEmit && turbo run _typecheck`, `turbo run _lint && tsc` and `turbo run _lint _typecheck` do not). A word after the task must start with a dash or directly follow a word that does, since the command line does not say which flags take a value, so a flag's value passes and a second task or other positional word does not; a multi-task public script belongs in a junction task that `dependsOn` the others. In any other package a prefixed script needs no public counterpart, and a bare script named after a task the root orchestrates (`lint` when the root has `_lint`) is reported, since the public name belongs to the root. The rule reads the command line as written and never what running it does.

`turbo-script-has-task` is the other direction for scripts: a prefixed script must be configured as a task, either in the root `turbo.json` (under its own name, as `//#name` in the root package, or as `package#name` in a member) or in the member's own `turbo.json`. A prefixed script that no task names is never run by turbo.

## Tasks and scripts match

`turbo-task-has-script` lints the root `turbo.json`. A task that no package implements is reported on its key, with these shapes exempt because turbo treats them differently. A junction task, one with `dependsOn` and no script anywhere, only groups other tasks. A `//#name` task is implemented by the root package's script `name`, whatever the script holds (a `":"` no-op or an unprefixed name such as `test:coverage` both count). A `package#name` task is implemented by the package of that name. Any other task is implemented by a workspace member's script, or by the root package's when the repository has no members, since turbo runs the root package for a task only then.

It also reports dead configuration: a `//#name` task or an aggregate (a task with `dependsOn`) that no other task lists in `dependsOn` or `with`, and that no root script invokes through turbo (`turbo run x`, `turbo x`, behind `pnpm` or by path), never runs. A root task that is only reachable from a CI workflow is not seen, because ESLint cannot read workflow files; give it a root script or list it in `exemptTasks`. A package's `turbo.json`, which extends the root, is not checked here.

## Cached tasks declare outputs

A task with no `outputs` key, or with `"outputs": null` (which turbo's schema allows), caches its log only, the same as `outputs: []` ([turbo configuration reference](https://turborepo.dev/docs/reference/configuration#outputs), [latest archived copy](https://web.archive.org/web/https://turborepo.dev/docs/reference/configuration)). A build task that forgot the key looks configured but restores nothing on a cache hit, and nothing separates it from a lint task that legitimately produces no files. `turbo-task-outputs` requires every cached task to declare `outputs`, using `[]` where there are none, so the absence is always a stated choice, and reports on the task key. A task that sets `cache: false`, or that only wires other tasks together (nothing but `dependsOn` and `description`), is exempt unless `requireEmptyOutputs` is set. A persistent task never completes, so it must set `cache: false`; that is reported instead of the outputs problem.

In a package's `turbo.json` a task is judged as merged over the root task of the same name, so a partial override that inherits `outputs` passes, and a problem the root already has is reported at the root only.

## Cached tasks include their tool configs

A cached task is stored under a key hashed from its `inputs`, which default to the files of its own package that are checked into source control ([`inputs` reference](https://turborepo.dev/docs/reference/configuration#inputs), [latest archived copy](https://web.archive.org/web/https://turborepo.dev/docs/reference/configuration)); the sources of the internal packages it depends on reach the key only through the `dependsOn` edges that run their tasks first. A shared config at the repository root (`eslint.config.ts`, `tsconfig.base.json`, `vitest.config.ts`) is not among them unless `globalDependencies` or an `$TURBO_ROOT$/` input lists it, so changing the root ESLint config can restore the previous lint result. A task with explicit `inputs` and no `$TURBO_DEFAULT$` replaces the default, so its own package's config files must be listed too.

`turbo-task-config-inputs` checks this for every task in the root `turbo.json`. It finds the packages whose script implements the task (the same way `turbo-task-has-script` does), reads the script's command for the tools in `toolConfigs`, and for each tool looks for the files its globs match directly inside the package and, for a package other than the root package, at the repository root. Each such file must be in the cache key: through `globalDependencies`, through the package's own files (unset `inputs`, or `$TURBO_DEFAULT$`), or through an `inputs` glob (relative to the package, or to the root behind `$TURBO_ROOT$/`), and not removed by a `!` glob. A file that a `!` glob drops is reported on its own, naming the glob, because the fix differs: an exclusion wins over `$TURBO_DEFAULT$` and over a glob that lists the file, so only narrowing or removing the `!` glob restores it. A package's own `turbo.json` is laid over the task first, so an override that replaces `inputs` is caught, and reported on the task's key in the root file with the packages named. Uncached tasks are skipped, and so is a script that names none of the tools (`pnpm run lint`, `tsdown`): the rule reads the command line as written and does not guess. A root file counts whenever its name matches the globs, whether or not the tool actually loads it, so narrow the globs (`tsconfig.base.json` rather than `tsconfig*.json`) where a root file is not an input of the package tasks.

Two failure modes stay guidance, because no source file shows them: a task whose script reads a file that no `inputs` glob names, which only running it reveals, and a task that reads an environment variable to select a backend, which must list it in `env`, since a hash over files cannot see it (the [environment variable check](#environment-variables-read-in-source) covers the variables read in source). A repository that wants the first checked runs each task with its file reads traced and compares them with `turbo run <task> --dry=json`, as a test of its own, because that needs an execution and a task's command. A glob that matches no tracked file is a separate case, checked by [`turbo-task-inputs-match-files`](#input-globs-match-tracked-files). A single-package repository needs no `packages:` glob: its root package is checked against its own files.

## Cached tasks declare inputs

A cached task with no `inputs` is keyed on every tracked file in its package, so an edit anywhere in it reruns the task, and a reader cannot tell which files it depends on. `turbo-task-inputs` requires `inputs` on every cached task, with `["$TURBO_DEFAULT$"]` where the task really reads the package's files. An empty list is reported on its own, since it names no file the task reads. A task that sets `cache: false`, or only wires other tasks together, is exempt, as is any task in `exemptTasks`. In a package's `turbo.json` a task is judged as merged over the root's entry, so a package that inherits `inputs` passes and a problem the root already has is reported at the root only. Off unless `requireInputs` is set.

## Input globs match tracked files

A glob in `inputs` that matches nothing, from a typo or from files that moved, hashes nothing and looks fine. `turbo-task-inputs-match-files` reads the files git tracks (`git ls-files --cached`) and reports each `inputs` glob that matches none, on the glob. A glob is relative to the package running the task, or to the repository root behind `$TURBO_ROOT$/`; in the root `turbo.json` it has to match in at least one package whose script implements the task, and in a package's `turbo.json` in that package. Negations and the `$TURBO_DEFAULT$` and `$TURBO_EXTENDS$` tokens are not checked, and neither is a task that no package implements. Matching is minimatch with `dot: true`, and a glob that names a directory counts as the files beneath it. The list is read once per linted `turbo.json`, and only when it has a glob to check; the rule throws outside a git work tree, so it cannot pass without the list. ESLint's `--cache` keys on the file and the configuration, not on the tracked files, so clear the cache after adding or removing files an `inputs` glob names. Off unless `requireMatchingInputs` is set.

## Writers list their outputs

A task that writes files but states `"outputs": []` restores nothing on a cache hit. `turbo-task-writer-outputs` reports an explicitly empty `outputs` on a cached task whose script visibly writes: a bundler or compiler (`next build`, `vite build`, `esbuild`, `parcel`, `rollup`, `tsdown`, `tsup`, `webpack`), `tsc` without `--noEmit`, `cp`, `mkdir`, `mv`, `tee` or `touch`, or a redirection into a file other than `/dev/null`, found through the package scripts it calls under every package manager. A task with no `outputs` key is left to `turbo-task-outputs`, so each task is reported once. A script that writes from inside a program (`jiti scripts/generate.ts`) is named under `writerTasks` with the reason. A task with `cache: false` or in `exemptTasks` is not reported. In a package's `turbo.json` the package's own script is read. Off unless `requireWriterOutputs` is set.

## Hooks and workflows run through turbo

A hook or workflow that runs `pnpm test` beside a `test` turbo task skips the cache that a developer's `turbo run test` fills. `turbo-scripts-run-through-turbo` reads the husky hooks (`.husky/<name>`, not the generated `.husky/_`) and the `run:` steps of `.github/workflows/*.yml` and `*.yaml`, and checks each root package script they call through `pnpm`, `yarn`, `npm run` or `bun run`. A script that reaches turbo, directly or through the scripts it calls (`"lint": "turbo run _lint"`), passes. Any other is reported with the file and line, as `bareScript` when `turbo.json` has a task of that name and as `scriptWithoutTask` when it has none. A script that cannot go through turbo by design is listed under `bareScripts` with the reason, and an entry that nothing runs is reported as stale. Only the root `turbo.json` is checked. Hooks and workflows are read as text, so a command assembled at runtime or a `run:` in flow style is not seen. Off unless `requireTurboInvocation` is set.

## Required dependsOn edges

Repositories disagree on how tasks depend on each other. Some make `_build` depend on `_typecheck` so a type error stops the build, some make `_typecheck` depend on `^_build` so it checks against built dependencies, and a workspace whose packages resolve each other's source directly needs `_typecheck` to depend on `^_typecheck`, since that edge brings a dependency's sources into the consumer's cache key. Which is right is a policy, so nothing is required unless the `taskGraph` option states it:

```ts
turboConfig({
  taskGraph: [
    { task: '_typecheck', dependsOn: ['^_typecheck'] },
    { task: '_build', dependsOn: ['_typecheck', '^_build'] },
  ],
});
```

`turbo-task-graph` reports each edge a named task lacks, on the task's key, comparing entries as written. A requirement for `_build` also applies to each `package#_build` entry of the root `turbo.json`, because turbo does not merge such an entry with the generic task: checked against turbo 2.10.8 with `turbo run --dry=json`, a `web#_build` entry that lists only `inputs` and `outputs` resolves with no `dependsOn` and no `env` at all, dropping what the generic `_build` declared. That is the case the option exists to catch, and it holds for `dependsOn` in any entry, so a package entry has to repeat every edge. A requirement never applies to the root package's own `//#_build` task unless written with that key. In a package's `turbo.json`, which does merge with the root ([package configurations](https://turborepo.dev/docs/reference/package-configurations), [latest archived copy](https://web.archive.org/web/https://turborepo.dev/docs/reference/package-configurations)), a key the package sets replaces the root's array unless it lists `$TURBO_EXTENDS$` to keep the root entries; the rule judges the merged task and reports an override that drops an edge the inherited task had. An edge the inherited task already lacks is reported at the root only. A requirement whose task matches no entry of the root `turbo.json` (a name written `_buidl`, or a `web#_build` for a package with no such entry) could never apply, so it is reported on the `tasks` key rather than passing silently; a generic name such as `_build` is met by the generic entry or any `package#_build` entry, but not by `//#_build` alone. `exemptTasks` skips a task here too, including its unmatched requirement.

## turbo.json hygiene

`turbo-json-hygiene` is a set of presence checks on `turbo.json`. Every `turbo.json` needs a `$schema`, so editors validate the file. The accepted forms are `https://<host>/schema.json`; the same URL on a versioned subdomain such as `https://v2-10-8.turborepo.dev/schema.json`; and a relative path to the schema the `turbo` package ships, such as `./node_modules/turbo/schema.json` or `../../node_modules/turbo/schema.json` in a package ([editor integration](https://turborepo.dev/docs/getting-started/editor-integration), [latest archived copy](https://web.archive.org/web/https://turborepo.dev/docs/getting-started/editor-integration)). The hosts default to the three turbo has published the URL under (`turborepo.com`, `turborepo.dev` and `turbo.build`), and `hygiene.schemaHosts` narrows them, so one host makes it canonical and the other hosts, with or without a version, are reported. The local path names no host, so it is accepted whatever `schemaHosts` holds. Two checks apply to the root `turbo.json` only and are off unless asked for:

- `hygiene.requireCiPassThrough: true` requires `CI` in `globalPassThroughEnv`, so tasks that read it see it without it entering their cache key.
- `hygiene.aggregateTask: { name, includes }` requires a task called `name` (for example `_prepush`) whose `dependsOn` lists every task in `includes`. Its name varies between repositories, hence the option. A graph-only task and one kept invocable with a `":"` root script and `cache: false` both pass, since the check reads the task entry and not the scripts. The name is matched against the task key exactly as written, so an aggregate kept invocable as a root script in a monorepo, which turbo knows as the root package's task, is given as `name: '//#_prepush'`.

```ts
turboConfig({
  hygiene: {
    requireCiPassThrough: true,
    aggregateTask: { name: '_prepush', includes: ['_lint', '_typecheck', '_test'] },
  },
});
```

## Environment variables read in source

Turbo's strict env mode strips variables a task has not declared, so a `process.env.X` read in source that no `turbo.json` lists in `env` or `globalEnv` fails at runtime or is missing from the cache key. Vercel's [`eslint-plugin-turbo`](https://github.com/vercel/turborepo/tree/main/packages/eslint-plugin-turbo) ([latest archived copy](https://web.archive.org/web/https://github.com/vercel/turborepo/tree/main/packages/eslint-plugin-turbo)) reports exactly that with `turbo/no-undeclared-env-vars`, and this package folds it in the way it does React and Next.js: `eslint-plugin-turbo` is an optional peer dependency, `exadevConfig()` uses it when it is resolvable, `exadevConfig({ turboEnv: true })` forces it on and throws when the plugin is missing, and `turboEnv: false` never loads it. It is a separate option from `turbo`, which configures this package's own rules and is off unless given.

Checked against the published package before adopting it: it ships `configs['flat/recommended']` and a flat-config usage section in its README, it declares peers `eslint >6.6.0` and `turbo >2.0.0`, and it is released alongside turbo itself. The peer range starts at 2.3.1, the first release whose published build exports `configs['flat/recommended']` (2.3.0 and every earlier release export only the legacy `recommended`, read from the published tarballs), so a repository on an older turbo 2 minor is not warned and none is held to a recent release. It finds the repository through ESLint's working directory: the root `turbo.json` and the `turbo.json` of every workspace package that extends it, so a variable declared in a package configuration counts for that package. Its config carries no `files`, so it is scoped here to JavaScript and TypeScript sources, and it is one block that is only added when the plugin resolves.

## Check and fix are separate tasks

Turbo hashes a task's inputs before the task runs. A task that then rewrites those inputs is stored under a key that no longer describes the files. This was confirmed against the installed turbo with a cached task whose script rewrites one of its inputs: the first run misses and rewrites, the second run misses again because the rewritten file hashes differently, the third hits; and restoring the file to its earlier content hits the first run's entry, replaying its log while leaving the file unfixed. So a cached check that passes `--fix` reports success on a cache hit without applying the fix its log describes, and rewrites files during CI.

`no-fix-in-cached-task-script` reports a script that turbo.json configures as a cached task (any script with a task entry that is not `cache: false`, found the way `turbo-script-has-task` finds it) and that passes one of `fixFlags`. The fix is an uncached task beside a fix-free check:

```json
{
  "scripts": {
    "_lint": "eslint . --cache --max-warnings 0",
    "_lint:fix": "eslint . --fix --cache --max-warnings 0",
    "lint": "turbo run _lint",
    "lint:fix": "turbo run _lint:fix"
  }
}
```

with `"_lint:fix": { "cache": false }` in `turbo.json`.

## Turbo boundaries

[`turbo boundaries`](https://turborepo.dev/docs/reference/boundaries) (experimental) checks source imports against package directories, declared dependencies and per-package tag rules. It only applies tag rules once the root `turbo.json` has a `boundaries` key and packages carry `tags`. These rules check that a repository has opted in; they do not check that the command passes. Trialled on a workspace with a large number of packages, `turbo boundaries` failed on every package whose `eslint.config.ts` or `stryker.config.ts` imported a shared file from the workspace root, reporting each as an import leaving the package. The command is therefore unusable on a workspace that shares configuration through root imports unless it uses `@boundaries-ignore` comments or another way of sharing configuration, and a passing rule set here does not imply a passing `turbo boundaries`. Never run `turbo boundaries --ignore=all`: on a copy it rewrote an import into a comment followed by an orphaned string literal, and the rerun passed only because the import had gone.

Tags cover allow and deny relations but not rank, rank skipping or cycles, so `no-uphill-dependency` and `no-dependency-cycle` remain useful alongside them.

- `turbo-boundaries-config` requires the root `turbo.json` to have a `boundaries` key; `"boundaries": {}` is enough to opt in.
- `turbo-package-tags` requires every workspace package to have its own `turbo.json` with `"extends": ["//"]` and a non-empty top-level `tags` list (the shape the [package configuration reference](https://turborepo.dev/docs/reference/package-configurations) documents). With `boundaries.groups` (`{ name, path? }`, `path` defaulting to `name`, relative to the repository root), the tags must also include the name of the group the package's directory falls under, the longest matching path, so the layout is declared once and the tags cannot drift from it: `exadevConfig({ workspaceArchitecture, turbo })` takes `boundaries.groups` from `workspaceArchitecture.groups` (and throws if `boundaries.groups` is given as well), while the standalone `turboConfig()` needs `boundaries.groups` and `workspaceArchitectureConfig()` needs `groups` passed from one shared array, since neither can see the other. A workspace package under no group throws rather than being skipped. Diagnostics land on the package's `package.json`, the one file every package has.
- `turbo-boundaries-script` requires the root package's `boundaries` script to be exactly `turbo boundaries`, and, with `boundaries.aggregateScript`, that script (the one run before pushing) to invoke it, directly or as `pnpm boundaries`, `npm run boundaries` or `pnpm run -s boundaries`. Package manager flags that take no value (`-s`, `--silent`, `-q`, `--quiet`, `--if-present`, `-w`, `--workspace-root`) may sit before the script name; a flag that takes a value cannot be told from a script name in a command line, so an aggregate that uses one (`pnpm --filter x boundaries`) is not recognised.
- `no-boundaries-ignore` bans the `@boundaries-ignore` comment, the same stance `noInlineConfig` takes on `eslint-disable`. A comment counts the way turbo reads it: its text, trimmed, starts with the directive. `turbo boundaries --ignore=all` inserts one above every import it reports, so the check could otherwise be silenced wholesale without anyone deciding to. Where a few reasoned exceptions are wanted, `boundaries.allowIgnore` lists `{ files, reason }` entries; `files` are globs relative to ESLint's working directory and `reason` is required.

```ts
const groups = [{ name: 'core' }, { name: 'features' }, { name: 'targets' }];

// Standalone: one shared array. exadevConfig({ workspaceArchitecture: { groups }, turbo }) derives it.
workspaceArchitectureConfig({ groups });
turboConfig({
  boundaries: {
    aggregateScript: 'check',
    groups,
    allowIgnore: [{ files: ['scripts/**'], reason: 'build scripts import the workspace root config' }],
  },
});
```
