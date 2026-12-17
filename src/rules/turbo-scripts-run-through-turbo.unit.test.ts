import json from '@eslint/json';
import { RuleTester } from 'eslint';
import { describe, expect, it } from 'vitest';
import { createMemoryFs } from './memory-fs';
import { turboOptionsSchema } from './turbo-options';
import turboScriptsRunThroughTurbo, { createTurboScriptsRunThroughTurboRule } from './turbo-scripts-run-through-turbo';

const scripts = {
  build: 'next build',
  check: 'turbo run _lint test',
  commitlint: 'commitlint',
  lint: 'turbo run _lint',
  _lint: 'eslint .',
  'check:prose': 'jiti scripts/check-prose.ts',
  test: 'vitest run',
};
const manifest = JSON.stringify({ scripts });
const tasks = JSON.stringify({ tasks: { _lint: { inputs: ['a'] }, 'check:prose': { inputs: ['a'] }, test: { inputs: ['a'] }, '//#rootOnly': {} } });

const repo = (files: Readonly<Record<string, string>>) => createMemoryFs({ '/repo/package.json': manifest, '/repo/turbo.json': tasks, ...files });
const ruleFor = (files: Readonly<Record<string, string>>) => createTurboScriptsRunThroughTurboRule({ fs: repo(files) });
const ruleTester = new RuleTester({ language: 'json/jsonc', languageOptions: { allowTrailingCommas: true }, plugins: { json } });
const ROOT = '/repo/turbo.json';
const on = [{ requireTurboInvocation: true }];

describe('turbo-scripts-run-through-turbo meta', () => {
  const rule = ruleFor({});

  it('carries the documented languages, docs and messages', () => {
    const { meta } = rule;
    if (meta === undefined) throw new Error('Unreachable: the rule always defines its own meta object literal.');
    expect(meta.type).toBe('problem');
    expect(meta.languages).toEqual(['json/json', 'json/jsonc']);
    expect(meta.schema).toEqual([turboOptionsSchema]);
    expect(meta.docs?.recommended).toBe(false);
    expect(meta.docs?.description).toBe('Require the package scripts that husky hooks and workflows run to reach turbo, so they share its cache.');
    expect(meta.docs?.url).toBe('https://github.com/ExaDev/eslint-config/blob/main/src/rules/turbo-scripts-run-through-turbo.ts');
    expect(Object.keys(meta.messages ?? {})).toEqual(['bareScript', 'scriptWithoutTask', 'staleBareScript']);
  });

  it('is exported as a ready-made rule', () => {
    expect(turboScriptsRunThroughTurbo.meta?.docs?.url).toBe(rule.meta?.docs?.url);
  });
});

const clean = ruleFor({
  '/repo/.husky/pre-push': 'pnpm install --frozen-lockfile\npnpm turbo run test check:prose\npnpm lint\nnpx pnpm run check\n',
  '/repo/.husky/commit-msg': 'pnpm exec commitlint --edit "$1"\n',
  '/repo/.husky/_/husky.sh': 'pnpm test\n',
});
const hookBare = ruleFor({ '/repo/.husky/pre-commit': '# a comment about pnpm test\npnpm check:prose --staged\n' });
const workflowBare = ruleFor({ '/repo/.github/workflows/ci.yml': 'jobs:\n  build:\n    steps:\n      - run: pnpm test\n' });
const workflowBlock = ruleFor({
  '/repo/.github/workflows/ci.yml': 'jobs:\n  build:\n    steps:\n      - name: checks\n        run: |\n          pnpm install --frozen-lockfile\n          npm run test &&\n            pnpm build\n      - run: pnpm turbo run test\n',
});
const quoted = ruleFor({ '/repo/.github/workflows/ci.yaml': 'jobs:\n  build:\n    steps:\n      - run: "pnpm test"\n' });
const managers = ruleFor({ '/repo/.husky/pre-commit': 'yarn test\nbun run test\nnpm test\npnpm -s test\n' });
const exempted = ruleFor({ '/repo/.husky/pre-commit': 'pnpm check:prose --staged\n', '/repo/.github/workflows/ci.yml': 'jobs:\n  x:\n    steps:\n      - run: pnpm commitlint --from a --to b\n' });
const reasons = { commitlint: 'reads the commit range, not the tree', 'check:prose': 'reads the staged files from the index' };
const nothing = ruleFor({});

ruleTester.run('turbo-scripts-run-through-turbo', clean, {
  valid: [
    // A script that delegates to turbo, directly or through another script, reaches it.
    { code: tasks, filename: ROOT, options: on },
    // Nothing is checked until the option is given.
    { code: tasks, filename: ROOT },
    // Only the root turbo.json is the one these hooks and workflows belong to.
    { code: '{"extends": ["//"]}', filename: ROOT, options: on },
  ],
  invalid: [],
});

ruleTester.run('turbo-scripts-run-through-turbo (nothing to run)', nothing, { valid: [{ code: tasks, filename: ROOT, options: on }], invalid: [] });

ruleTester.run('turbo-scripts-run-through-turbo (hook)', hookBare, {
  valid: [],
  invalid: [{ code: tasks, filename: ROOT, options: on, errors: [{ messageId: 'bareScript', data: { file: '.husky/pre-commit', line: 2, script: 'check:prose' } }] }],
});

ruleTester.run('turbo-scripts-run-through-turbo (workflow)', workflowBare, {
  valid: [],
  invalid: [{ code: tasks, filename: ROOT, options: on, errors: [{ messageId: 'bareScript', data: { file: '.github/workflows/ci.yml', line: 4, script: 'test' } }] }],
});

ruleTester.run('turbo-scripts-run-through-turbo (quoted run)', quoted, {
  valid: [],
  invalid: [{ code: tasks, filename: ROOT, options: on, errors: [{ messageId: 'bareScript', data: { file: '.github/workflows/ci.yaml', line: 4, script: 'test' } }] }],
});

ruleTester.run('turbo-scripts-run-through-turbo (block run)', workflowBlock, {
  valid: [],
  invalid: [
    {
      code: tasks,
      filename: ROOT,
      options: on,
      errors: [
        { messageId: 'bareScript', data: { file: '.github/workflows/ci.yml', line: 7, script: 'test' } },
        { messageId: 'scriptWithoutTask', data: { file: '.github/workflows/ci.yml', line: 8, script: 'build' } },
      ],
    },
  ],
});

ruleTester.run('turbo-scripts-run-through-turbo (package managers)', managers, {
  valid: [],
  invalid: [
    {
      code: tasks,
      filename: ROOT,
      options: on,
      errors: [
        { messageId: 'bareScript', data: { file: '.husky/pre-commit', line: 1, script: 'test' } },
        { messageId: 'bareScript', data: { file: '.husky/pre-commit', line: 2, script: 'test' } },
        { messageId: 'bareScript', data: { file: '.husky/pre-commit', line: 4, script: 'test' } },
      ],
    },
  ],
});

ruleTester.run('turbo-scripts-run-through-turbo (bareScripts)', exempted, {
  valid: [{ code: tasks, filename: ROOT, options: [{ requireTurboInvocation: true, bareScripts: reasons }] }],
  invalid: [
    {
      code: tasks,
      filename: ROOT,
      options: on,
      errors: [
        { messageId: 'bareScript', data: { file: '.husky/pre-commit', line: 1, script: 'check:prose' } },
        { messageId: 'scriptWithoutTask', data: { file: '.github/workflows/ci.yml', line: 4, script: 'commitlint' } },
      ],
    },
    // A script listed as bare that no hook or workflow runs is a stale entry.
    { code: tasks, filename: ROOT, options: [{ requireTurboInvocation: true, bareScripts: { ...reasons, lint: 'nothing runs it bare' } }], errors: [{ messageId: 'staleBareScript', data: { script: 'lint' } }] },
  ],
});
