import json from '@eslint/json';
import { Linter, RuleTester } from 'eslint';
import { describe, expect, it } from 'vitest';
import { createMemoryFs } from './memory-fs';
import { turboOptionsSchema } from './turbo-options';
import turboTaskInputsMatchFiles, { createTurboTaskInputsMatchFilesRule } from './turbo-task-inputs-match-files';

const fs = createMemoryFs({
  '/repo/turbo.json': '{}',
  '/repo/pnpm-workspace.yaml': 'packages:\n  - packages/*\n',
  '/repo/package.json': JSON.stringify({ scripts: { _root: 'echo' } }),
  '/repo/packages/web/package.json': JSON.stringify({ name: 'web', scripts: { _lint: 'eslint .', _build: 'tsup' } }),
  '/repo/packages/web/turbo.json': '{"extends": ["//"]}',
  '/repo/packages/api/package.json': JSON.stringify({ name: 'api', scripts: { _lint: 'eslint .' } }),
});

const tracked = [
  'package.json',
  'eslint.config.ts',
  'tsconfig.base.json',
  'packages/web/package.json',
  'packages/web/src/a.ts',
  'packages/web/src/deep/b.tsx',
  'packages/web/.eslintrc.json',
  'packages/api/package.json',
  'packages/api/lib/c.ts',
];
const reads: string[] = [];
const rule = createTurboTaskInputsMatchFilesRule({
  fs,
  trackedFiles: (root: string) => {
    reads.push(root);

    return tracked;
  },
});
const ruleTester = new RuleTester({ language: 'json/jsonc', languageOptions: { allowTrailingCommas: true }, plugins: { json } });

function turbo(tasks: Readonly<Record<string, unknown>>, extra: Readonly<Record<string, unknown>> = {}): string {
  return JSON.stringify({ ...extra, tasks }, null, 2);
}

const ROOT = '/repo/turbo.json';
const EXTENDS = { extends: ['//'] };
const WEB = '/repo/packages/web/turbo.json';
const on = [{ requireMatchingInputs: true }];

describe('turbo-task-inputs-match-files meta', () => {
  it('carries the documented languages, docs and messages', () => {
    const { meta } = rule;
    if (meta === undefined) throw new Error('Unreachable: the rule always defines its own meta object literal.');
    expect(meta.type).toBe('problem');
    expect(meta.languages).toEqual(['json/json', 'json/jsonc']);
    expect(meta.schema).toEqual([turboOptionsSchema]);
    expect(meta.docs?.recommended).toBe(false);
    expect(meta.docs?.description).toBe('Require every inputs glob of a turbo task to match a file git tracks.');
    expect(meta.docs?.url).toBe('https://github.com/ExaDev/eslint-config/blob/main/src/rules/turbo-task-inputs-match-files.ts');
    expect(Object.keys(meta.messages ?? {})).toEqual(['deadGlob']);
  });

  it('is exported as a ready-made rule', () => {
    expect(turboTaskInputsMatchFiles.meta?.docs?.url).toBe(rule.meta?.docs?.url);
  });
});

ruleTester.run('turbo-task-inputs-match-files', rule, {
  valid: [
    // Globs are relative to each package that implements the task.
    { code: turbo({ _lint: { inputs: ['src/**', 'package.json'] } }), filename: ROOT, options: on },
    // A glob only has to match in one of the packages that run the task.
    { code: turbo({ _lint: { inputs: ['lib/**'] } }), filename: ROOT, options: on },
    { code: turbo({ _build: { inputs: ['src/**/*.{ts,tsx}', 'src/deep/?.tsx', 'src/[a]*.ts', 'src'] } }), filename: ROOT, options: on },
    // A dotted file is matched by a wildcard.
    { code: turbo({ _build: { inputs: ['*.json', '.eslintrc.*'] } }), filename: ROOT, options: on },
    // $TURBO_ROOT$ is relative to the repository root, and ./ is the package directory.
    { code: turbo({ _lint: { inputs: ['$TURBO_ROOT$/eslint.config.ts', '$TURBO_ROOT$/tsconfig.*.json', './package.json'] } }), filename: ROOT, options: on },
    // Negations and turbo's own tokens are not globs to check.
    { code: turbo({ _lint: { inputs: ['$TURBO_DEFAULT$', '!src/gone/**', '$TURBO_EXTENDS$', '!never/**'] } }), filename: ROOT, options: on },
    { code: turbo({ _lint: {}, _unscripted: { inputs: ['nothing/**'] } }), filename: ROOT, options: on },
    // In a package, the glob is relative to that package.
    { code: turbo({ _build: { inputs: ['src/**'] } }, EXTENDS), filename: WEB, options: on },
    // Nothing is checked until the option is given.
    { code: turbo({ _lint: { inputs: ['missing/**'] } }), filename: ROOT },
    { code: '{}', filename: ROOT, options: on },
  ],
  invalid: [
    { code: turbo({ _lint: { inputs: ['nope/**'] } }), filename: ROOT, options: on, errors: [{ messageId: 'deadGlob', data: { glob: 'nope/**', task: '_lint' } }] },
    { code: turbo({ _lint: { inputs: ['src/**/*.mts'] } }), filename: ROOT, options: on, errors: [{ messageId: 'deadGlob', data: { glob: 'src/**/*.mts', task: '_lint' } }] },
    // A $TURBO_ROOT$ glob is not looked for inside the packages.
    { code: turbo({ _lint: { inputs: ['$TURBO_ROOT$/src/**'] } }), filename: ROOT, options: on, errors: [{ messageId: 'deadGlob', data: { glob: '$TURBO_ROOT$/src/**', task: '_lint' } }] },
    // And a package glob is not looked for at the root.
    { code: turbo({ _build: { inputs: ['eslint.config.ts'] } }), filename: ROOT, options: on, errors: [{ messageId: 'deadGlob', data: { glob: 'eslint.config.ts', task: '_build' } }] },
    {
      code: turbo({ _lint: { inputs: ['src/**', 'post/**', '$TURBO_ROOT$/missing.json'] } }),
      filename: ROOT,
      options: on,
      errors: [
        { messageId: 'deadGlob', data: { glob: 'post/**', task: '_lint' } },
        { messageId: 'deadGlob', data: { glob: '$TURBO_ROOT$/missing.json', task: '_lint' } },
      ],
    },
    // A package turbo.json is checked against its own package only.
    { code: turbo({ _build: { inputs: ['lib/**'] } }, EXTENDS), filename: WEB, options: on, errors: [{ messageId: 'deadGlob', data: { glob: 'lib/**', task: '_build' } }] },
    // A negation does not subtract from what a positive glob matches.
    { code: turbo({ _lint: { inputs: ['!src/**', 'gone/**'] } }), filename: ROOT, options: on, errors: [{ messageId: 'deadGlob', data: { glob: 'gone/**', task: '_lint' } }] },
  ],
});

describe('turbo-task-inputs-match-files tracked files', () => {
  const verify = (code: string, options: Readonly<Record<string, unknown>>) =>
    new Linter({ cwd: '/repo' }).verify(code, [{ files: ['turbo.json'], language: 'json/jsonc', plugins: { json, t: { rules: { r: rule } } }, rules: { 't/r': ['error', options] } }], { filename: ROOT });

  it('are read once per file, and only when a glob needs checking', () => {
    reads.length = 0;
    expect(verify(turbo({ _lint: { inputs: ['$TURBO_DEFAULT$', '!x'] } }), { requireMatchingInputs: true })).toEqual([]);
    expect(verify('{}', { requireMatchingInputs: true })).toEqual([]);
    expect(verify(turbo({ _lint: { inputs: ['nope/**'] } }), {})).toEqual([]);
    expect(reads).toEqual([]);
    expect(verify(turbo({ _lint: { inputs: ['src/**', 'lib/**'] } }), { requireMatchingInputs: true })).toEqual([]);
    expect(reads).toEqual(['/repo']);
  });
});
