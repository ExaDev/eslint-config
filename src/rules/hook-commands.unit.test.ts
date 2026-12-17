import { describe, expect, it } from 'vitest';
import { createMemoryFs } from './memory-fs';
import { commandLines, readHookAndWorkflowFiles } from './hook-commands';

/** The 1-based line of the first line of `text` that contains `needle`. */
function lineOf(text: string, needle: string): number {
  return text.split('\n').findIndex((line) => line.includes(needle)) + 1;
}

describe('commandLines', () => {
  it('reads each non-comment line of a hook, joining backslash continuations', () => {
    const text = '# note\npnpm a \\\n  --b\n\npnpm c\n';

    expect(commandLines({ path: '.husky/pre-push', text })).toEqual([
      { file: '.husky/pre-push', line: lineOf(text, 'pnpm a'), text: 'pnpm a --b' },
      { file: '.husky/pre-push', line: lineOf(text, 'pnpm c'), text: 'pnpm c' },
    ]);
  });

  it('reads plain, quoted and block run values of a workflow', () => {
    const text = ['steps:', '  - run: pnpm a', "  - run: 'pnpm b'", '  - name: c', '    run: >-', '      pnpm c', '      pnpm d', '  - run: pnpm e'].join('\n');
    const expected = ['pnpm a', 'pnpm b', 'pnpm c', 'pnpm d', 'pnpm e'].map((command) => [lineOf(text, command), command]);

    expect(commandLines({ path: '.github/workflows/x.yml', text }).map((line) => [line.line, line.text])).toEqual(expected);
  });

  it('reads a literal block, stops at its indentation and ignores comments inside it', () => {
    const text = ['steps:', '  - run: |', '      # comment', '      pnpm a \\', '        --b', '', '      pnpm c', '  - name: not a command'].join('\n');

    expect(commandLines({ path: '.github/workflows/x.yaml', text }).map((line) => [line.line, line.text])).toEqual([
      [lineOf(text, 'pnpm a'), 'pnpm a --b'],
      [lineOf(text, 'pnpm c'), 'pnpm c'],
    ]);
  });

  it('ends a block at the next key of the same step, which sits after the dash', () => {
    const text = ['steps:', '  - run: |', '      pnpm a', '    name: sibling', '    env: x'].join('\n');

    expect(commandLines({ path: '.github/workflows/x.yml', text }).map((line) => line.text)).toEqual(['pnpm a']);
  });

  it('reads nothing from a workflow with no run value', () => {
    expect(commandLines({ path: '.github/workflows/x.yml', text: 'name: x\non: push\n' })).toEqual([]);
  });
});

describe('readHookAndWorkflowFiles', () => {
  const fs = createMemoryFs({
    '/repo/.husky/pre-push': 'pnpm test\n',
    '/repo/.husky/_/husky.sh': 'generated\n',
    '/repo/.husky/_h': 'generated\n',
    '/repo/.github/workflows/ci.yml': 'a\n',
    '/repo/.github/workflows/release.yaml': 'b\n',
    '/repo/.github/workflows/notes.md': 'c\n',
  });

  it('lists the hooks without the generated files and the yaml workflows, each by its path under the root', () => {
    expect(readHookAndWorkflowFiles(fs, '/repo')).toEqual([
      { path: '.husky/pre-push', text: 'pnpm test\n' },
      { path: '.github/workflows/ci.yml', text: 'a\n' },
      { path: '.github/workflows/release.yaml', text: 'b\n' },
    ]);
  });

  it('lists nothing for a repository with neither', () => {
    expect(readHookAndWorkflowFiles(createMemoryFs({ '/repo/package.json': '{}' }), '/repo')).toEqual([]);
  });
});
