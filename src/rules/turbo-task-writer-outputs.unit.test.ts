import json from '@eslint/json';
import { RuleTester } from 'eslint';
import { describe, expect, it } from 'vitest';
import { createMemoryFs } from './memory-fs';
import { turboOptionsSchema } from './turbo-options';
import turboTaskWriterOutputs, { createTurboTaskWriterOutputsRule } from './turbo-task-writer-outputs';

const rootScripts = {
  build: 'pnpm fetch && next build --webpack',
  bundle: 'esbuild src/index.ts --outfile=dist/index.js',
  check: 'pnpm build && vitest run',
  copy: 'cp a b',
  fetch: 'jiti scripts/fetch.ts',
  generate: 'jiti scripts/generate.ts',
  lint: 'eslint .',
  list: 'ls > /dev/null && echo done 2>&1',
  npmCheck: 'npm run build',
  redirect: 'echo done > result.txt',
  typecheck: 'tsc --noEmit',
  typesEmit: 'tsc -p tsconfig.build.json',
  viaExec: 'FOO=1 pnpm exec tsup src/index.ts',
  yarnCheck: 'yarn build',
};

const single = createMemoryFs({ '/repo/turbo.json': '{}', '/repo/package.json': JSON.stringify({ scripts: rootScripts }) });
const workspace = createMemoryFs({
  '/repo/turbo.json': '{}',
  '/repo/pnpm-workspace.yaml': 'packages:\n  - packages/*\n',
  '/repo/package.json': JSON.stringify({ scripts: { lint: 'eslint .' } }),
  '/repo/packages/web/package.json': JSON.stringify({ name: 'web', scripts: { build: 'tsup src/index.ts', lint: 'eslint .' } }),
  '/repo/packages/web/turbo.json': '{"extends": ["//"]}',
  '/repo/packages/api/package.json': JSON.stringify({ name: 'api', scripts: { lint: 'eslint .' } }),
});

const rule = createTurboTaskWriterOutputsRule({ fs: single });
const workspaceRule = createTurboTaskWriterOutputsRule({ fs: workspace });
const ruleTester = new RuleTester({ language: 'json/jsonc', languageOptions: { allowTrailingCommas: true }, plugins: { json } });

function turbo(tasks: Readonly<Record<string, unknown>>, extra: Readonly<Record<string, unknown>> = {}): string {
  return JSON.stringify({ ...extra, tasks }, null, 2);
}

const ROOT = '/repo/turbo.json';
const EXTENDS = { extends: ['//'] };
const WEB = '/repo/packages/web/turbo.json';
const on = [{ requireWriterOutputs: true }];
const emptyOutputs = { outputs: [] };

describe('turbo-task-writer-outputs meta', () => {
  it('carries the documented languages, docs and messages', () => {
    const { meta } = rule;
    if (meta === undefined) throw new Error('Unreachable: the rule always defines its own meta object literal.');
    expect(meta.type).toBe('problem');
    expect(meta.languages).toEqual(['json/json', 'json/jsonc']);
    expect(meta.schema).toEqual([turboOptionsSchema]);
    expect(meta.docs?.recommended).toBe(false);
    expect(meta.docs?.description).toBe('Require a turbo task whose script writes files to list them in a non-empty outputs.');
    expect(meta.docs?.url).toBe('https://github.com/ExaDev/eslint-config/blob/main/src/rules/turbo-task-writer-outputs.ts');
    expect(Object.keys(meta.messages ?? {})).toEqual(['writerWithoutOutputs', 'listedWriterWithoutOutputs']);
  });

  it('is exported as a ready-made rule', () => {
    expect(turboTaskWriterOutputs.meta?.docs?.url).toBe(rule.meta?.docs?.url);
  });
});

ruleTester.run('turbo-task-writer-outputs', rule, {
  valid: [
    { code: turbo({ build: { outputs: ['dist/**'] }, check: { outputs: ['dist/**'] } }), filename: ROOT, options: on },
    // A script that writes nothing may say so.
    { code: turbo({ lint: emptyOutputs, typecheck: emptyOutputs, list: emptyOutputs }), filename: ROOT, options: on },
    { code: turbo({ fetch: emptyOutputs, generate: emptyOutputs }), filename: ROOT, options: on },
    // A missing outputs key is turbo-task-outputs' to report, not this rule's.
    { code: turbo({ build: {}, bundle: { inputs: ['src/**'] } }), filename: ROOT, options: on },
    // Nothing is cached, so nothing is restored.
    { code: turbo({ build: { cache: false, outputs: [] } }), filename: ROOT, options: on },
    { code: turbo({ unscripted: emptyOutputs }), filename: ROOT, options: on },
    { code: turbo({ generate: { outputs: ['generated/**'] } }), filename: ROOT, options: [{ requireWriterOutputs: true, writerTasks: { generate: 'writes the generated files' } }] },
    // Nothing is checked until the option is given.
    { code: turbo({ build: emptyOutputs, generate: emptyOutputs }), filename: ROOT },
    { code: turbo({ generate: emptyOutputs }), filename: ROOT, options: [{ writerTasks: { generate: 'writes the generated files' } }] },
    { code: turbo({ build: emptyOutputs }), filename: ROOT, options: [{ requireWriterOutputs: true, exemptTasks: ['build'] }] },
    { code: '{}', filename: ROOT, options: on },
  ],
  invalid: [
    { code: turbo({ build: emptyOutputs }), filename: ROOT, options: on, errors: [{ messageId: 'writerWithoutOutputs', data: { task: 'build', command: 'next build --webpack' } }] },
    // A script that calls writers is a writer, through every package manager.
    { code: turbo({ check: emptyOutputs }), filename: ROOT, options: on, errors: [{ messageId: 'writerWithoutOutputs', data: { task: 'check', command: 'next build --webpack' } }] },
    { code: turbo({ npmCheck: emptyOutputs }), filename: ROOT, options: on, errors: [{ messageId: 'writerWithoutOutputs', data: { task: 'npmCheck', command: 'next build --webpack' } }] },
    { code: turbo({ yarnCheck: emptyOutputs }), filename: ROOT, options: on, errors: [{ messageId: 'writerWithoutOutputs', data: { task: 'yarnCheck', command: 'next build --webpack' } }] },
    { code: turbo({ bundle: emptyOutputs }), filename: ROOT, options: on, errors: [{ messageId: 'writerWithoutOutputs', data: { task: 'bundle', command: 'esbuild src/index.ts --outfile=dist/index.js' } }] },
    { code: turbo({ copy: emptyOutputs }), filename: ROOT, options: on, errors: [{ messageId: 'writerWithoutOutputs', data: { task: 'copy', command: 'cp a b' } }] },
    { code: turbo({ redirect: emptyOutputs }), filename: ROOT, options: on, errors: [{ messageId: 'writerWithoutOutputs', data: { task: 'redirect', command: 'echo done > result.txt' } }] },
    { code: turbo({ typesEmit: emptyOutputs }), filename: ROOT, options: on, errors: [{ messageId: 'writerWithoutOutputs', data: { task: 'typesEmit', command: 'tsc -p tsconfig.build.json' } }] },
    { code: turbo({ viaExec: emptyOutputs }), filename: ROOT, options: on, errors: [{ messageId: 'writerWithoutOutputs', data: { task: 'viaExec', command: 'FOO=1 pnpm exec tsup src/index.ts' } }] },
    // A task named under writerTasks writes from inside a program the command line does not reveal.
    {
      code: turbo({ generate: emptyOutputs }),
      filename: ROOT,
      options: [{ requireWriterOutputs: true, writerTasks: { generate: 'writes the generated files' } }],
      errors: [{ messageId: 'listedWriterWithoutOutputs', data: { task: 'generate', command: 'jiti scripts/generate.ts' } }],
    },
  ],
});

ruleTester.run('turbo-task-writer-outputs in a workspace', workspaceRule, {
  valid: [
    { code: turbo({ lint: emptyOutputs }), filename: ROOT, options: on },
    // The package entry inherits the root's outputs, so there is nothing of its own to report.
    { code: turbo({ build: { dependsOn: ['^build'] } }, EXTENDS), filename: WEB, options: on },
    { code: turbo({ lint: emptyOutputs }, EXTENDS), filename: WEB, options: on },
  ],
  invalid: [
    // The task is implemented by the workspace members, not the root package.
    { code: turbo({ build: emptyOutputs }), filename: ROOT, options: on, errors: [{ messageId: 'writerWithoutOutputs', data: { task: 'build', command: 'tsup src/index.ts' } }] },
    { code: turbo({ build: emptyOutputs }, EXTENDS), filename: WEB, options: on, errors: [{ messageId: 'writerWithoutOutputs', data: { task: 'build', command: 'tsup src/index.ts' } }] },
    { code: turbo({ 'web#build': emptyOutputs }), filename: ROOT, options: on, errors: [{ messageId: 'writerWithoutOutputs', data: { task: 'web#build', command: 'tsup src/index.ts' } }] },
  ],
});
