# File-level rules

Rules that check one file against a convention that depends on its path.

`required-exports`, `required-imports`, `import-policy` and `filename-pattern` check one file against a convention that depends on its path. Each self-scopes through `context.filename`, so it is a no-op on every other file and can sit in a shared config without a `files` array of its own. None needs type information, and none is in `recommended`, since each takes options only a project can supply.

`files` in these rules is a glob, or a list of globs, matched against the path relative to ESLint's working directory. A file glob is a [minimatch](https://github.com/isaacs/minimatch) glob, the matcher ESLint applies to a config's `files`, with every form minimatch supports (braces, extglob, POSIX classes, `[...]` classes, `**`), so a glob selects here what it selects there. Two things are this package's own: a leading `!` marks an exclusion (so a glob that opens an extglob negation is written `@(!(a))x`, not `!(a)x`), and a glob without a `/` names a file at any depth, so `fake.ts` and `**/fake.ts` are the same. A wildcard in a rule scope does not match a dot-prefixed name unless the glob writes the dot (minimatch `dot: false`), whereas the agent skills options, which must select what ESLint selects, match dot-prefixed names (`dot: true`, as ESLint does). A glob minimatch cannot compile, one that starts with `#` (a comment to minimatch) or with a second `!`, and one that starts or ends with `/` (a file path is neither absolute nor a directory, so it would select nothing: write `src/**`, not `/src/**` or `src/`) is rejected when the option is read, with an error naming the option and the glob. A specifier pattern may start with `/`.

Because a file glob is a minimatch glob, these follow minimatch, which other glob libraries read differently: a brace group with one element (`{b}`) is literal text; `{a..c}` and `{1..3}` are ranges; extglob groups (`@(a|b)`, `!(a)`), POSIX classes (`[[:alpha:]]`) and `[\^a]` negation are live; an empty alternative (`{,a}`) is an empty path piece, not a dropped one; `dir/**` selects what is under `dir` but not the bare path `dir`, for a file glob as for a specifier (where the pattern's own subpath rule then also selects `dir`); a leading `!` is always this package's exclusion marker, so `!!!x` excludes `x`; and an escaped pipe before a wildcard (`\|*`) is read by minimatch as an alternation, so it matches nearly any one-segment path. The forms rejected when an option is read are exactly four: a glob minimatch cannot compile, a glob that starts with `#`, a glob with a second `!` after the exclusion marker, and a file glob that starts or ends with `/`.

## Required exports

```ts
'exadev/required-exports': ['error', [
  { files: '**/contract/src/errors.ts', exports: ['ContractError', 'contractErrorSchema'] },
  { files: 'fake.ts', exports: ['createFake'] },
]]
```

A file matching `files` must export every name in `exports`. Counted: `export const`, `let`, `var` (destructuring included), functions, classes, enums, interfaces, type aliases and namespaces, `export { a, b as c }` with or without `from`, `export type { ... }`, `export * as ns from`, and `export default` as the name `default`. `export = x` (a CommonJS-style TypeScript module) counts nothing, since it exports the value rather than a name. A bare `export * from './x'` counts nothing, because the names it forwards live in a file this rule does not read; list the names in an explicit re-export if a barrel must satisfy the rule. When several entries match one file, the file is reported once, listing every missing name.

## Required imports

```ts
'exadev/required-imports': ['error', [
  {
    files: '**/adapters/*/src/**/*.test.ts',
    from: ['**/contract/src/*conformance*', '@acme/contract/conformance'],
    call: true,
  },
]]
```

A file matching `files` must import at least one binding from a module whose specifier matches `from` (a pattern or a list). With `call: true` it must also call a binding it imported from there, which a bare import that is never used does not satisfy. A call counts wherever it sits (module top level or inside a callback), including through a namespace or default import (`kit.run(...)`), a non-null assertion (`kit!()`), a construction (`new Kit()`) and a tagged template (``kit`x` ``); passing the binding as an argument is not a call. Side-effect imports and type-only imports (`import type`, or every specifier inline `type`) bind no runtime value and do not count.

Resolution is by specifier pattern, not through the module graph, so no type information is needed and the package need not be installed. A `from` pattern follows the rules in [Specifier patterns](#specifier-patterns): a relative specifier such as `../../contract/src/run-conformance` is matched by the path it resolves to (the reference implementation's form), and a package specifier such as `@acme/contract/conformance/pg` is matched as written (the adapter's form). List both forms in `from` to cover a kit imported either way. The rule proves the kit is wired in, not that the kit is any good, and a skipped test still satisfies it.

Each unsatisfied entry reports once on the program node.

## Specifier patterns

`required-imports` (`from`) and [`import-policy`](./import-policy.md#import-policy) (`specifiers`) match module specifiers the same way:

- Patterns are minimatch globs read by this package alone (a leading `#` is a Node subpath import here, not a comment, and a leading `!` marks an exclusion), and each also selects everything beneath it, so `fs` selects `fs/promises` and `@scope/pkg` selects `@scope/pkg/sub`, and a pattern ending in `/**` also selects the directory it names.
- A leading `node:` is ignored on both sides, so `fs` and `node:fs` are one builtin.
- A relative specifier is resolved against the linted file's directory to a path relative to the working directory, then matched only by patterns containing a `/`. A bare pattern such as `fs` therefore never selects `./fs`. A relative specifier that leaves the working directory matches nothing.
- A pattern minimatch cannot compile is rejected when the option is read, naming the option and the pattern, since one that never matches would leave a hole in a policy.
- Nothing is resolved through `node_modules` or the TypeScript path map, so an alias such as `@/db` is matched as the string it is.
