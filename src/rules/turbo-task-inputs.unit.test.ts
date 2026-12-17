import json from '@eslint/json';
import { RuleTester } from 'eslint';
import { describe, expect, it } from 'vitest';
import { createMemoryFs } from './memory-fs';
import { turboOptionsSchema } from './turbo-options';
import turboTaskInputs, { createTurboTaskInputsRule } from './turbo-task-inputs';

const fs = createMemoryFs({
  '/repo/turbo.json': JSON.stringify({ tasks: { _lint: {}, _test: { inputs: ['src/**'] } } }),
  '/repo/package.json': '{}',
  '/repo/packages/web/turbo.json': '{"extends": ["//"]}',
});

const rule = createTurboTaskInputsRule({ fs });
const ruleTester = new RuleTester({ language: 'json/jsonc', languageOptions: { allowTrailingCommas: true }, plugins: { json } });

function turbo(tasks: Readonly<Record<string, unknown>>, extra: Readonly<Record<string, unknown>> = {}): string {
  return JSON.stringify({ ...extra, tasks }, null, 2);
}

const ROOT = '/repo/turbo.json';
const EXTENDS = { extends: ['//'] };
const WEB = '/repo/packages/web/turbo.json';
const on = [{ requireInputs: true }];
const FIRST_TASK_LINE = 3;

describe('turbo-task-inputs meta', () => {
  it('carries the documented languages, docs and messages', () => {
    const { meta } = rule;
    if (meta === undefined) throw new Error('Unreachable: the rule always defines its own meta object literal.');
    expect(meta.type).toBe('problem');
    expect(meta.languages).toEqual(['json/json', 'json/jsonc']);
    expect(meta.schema).toEqual([turboOptionsSchema]);
    expect(meta.docs?.recommended).toBe(false);
    expect(meta.docs?.description).toBe('Require every cached turbo task to declare the files it reads in inputs.');
    expect(meta.docs?.url).toBe('https://github.com/ExaDev/eslint-config/blob/main/src/rules/turbo-task-inputs.ts');
    expect(Object.keys(meta.messages ?? {})).toEqual(['missingInputs', 'emptyInputs']);
  });

  it('is exported as a ready-made rule', () => {
    expect(turboTaskInputs.meta?.docs?.url).toBe(rule.meta?.docs?.url);
  });
});

ruleTester.run('turbo-task-inputs', rule, {
  valid: [
    { code: turbo({ build: { inputs: ['src/**'] }, lint: { inputs: ['$TURBO_DEFAULT$'] } }), filename: ROOT, options: on },
    // Uncached and graph-only tasks hash nothing worth listing.
    { code: turbo({ dev: { cache: false, persistent: true }, check: { dependsOn: ['build'], description: 'all checks' } }), filename: ROOT, options: on },
    { code: turbo({ '//#x': {}, y: {} }), filename: ROOT, options: [{ requireInputs: true, exemptTasks: ['//#x', 'y'] }] },
    // Nothing is required until the option is given.
    { code: turbo({ build: {}, lint: { inputs: [] } }), filename: ROOT },
    { code: turbo({ build: {} }), filename: ROOT, options: [{ requireInputs: false }] },
    // A package task inherits the root's inputs, and one that has none is reported at the root only.
    { code: turbo({ _test: { outputs: [] } }, EXTENDS), filename: WEB, options: on },
    { code: turbo({ _lint: { outputs: [] } }, EXTENDS), filename: WEB, options: on },
    { code: '{\n  // tasks\n  "tasks": {"build": {"inputs": ["src/**"],},},\n}', filename: ROOT, options: on },
    { code: '{}', filename: ROOT, options: on },
  ],
  invalid: [
    { code: turbo({ build: {} }), filename: ROOT, options: on, errors: [{ messageId: 'missingInputs', data: { task: 'build' }, line: FIRST_TASK_LINE }] },
    { code: turbo({ build: { outputs: ['dist/**'] } }), filename: ROOT, options: on, errors: [{ messageId: 'missingInputs', data: { task: 'build' } }] },
    { code: turbo({ build: { inputs: [] } }), filename: ROOT, options: on, errors: [{ messageId: 'emptyInputs', data: { task: 'build' } }] },
    {
      code: turbo({ lint: { inputs: ['src/**'] }, test: {}, '//#root': { cache: true } }),
      filename: ROOT,
      options: on,
      errors: [
        { messageId: 'missingInputs', data: { task: 'test' } },
        { messageId: 'missingInputs', data: { task: '//#root' } },
      ],
    },
    // An override that replaces the root's inputs with an empty list is reported on the override.
    { code: turbo({ _test: { inputs: [] } }, EXTENDS), filename: WEB, options: on, errors: [{ messageId: 'emptyInputs', data: { task: '_test' } }] },
    // A package task of its own, with no root entry of that name.
    { code: turbo({ _local: {} }, EXTENDS), filename: WEB, options: on, errors: [{ messageId: 'missingInputs', data: { task: '_local' } }] },
  ],
});
