import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { gitTrackedFiles } from './tracked-files';

const directories: string[] = [];

function git(cwd: string, args: readonly string[]): void {
  const run = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (run.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${run.stderr}`);
}

function repository(files: Readonly<Record<string, string>>, tracked: readonly string[]): string {
  const root = mkdtempSync(join(tmpdir(), 'tracked-files-'));
  directories.push(root);
  git(root, ['init', '-q']);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  git(root, ['add', '--', ...tracked]);

  return root;
}

afterAll(() => {
  for (const directory of directories) rmSync(directory, { force: true, recursive: true });
});

describe('gitTrackedFiles', () => {
  it('lists the files the index holds, relative to the root, and not the ones it does not', () => {
    const root = repository({ 'a.txt': 'a', 'src/b.ts': 'b', 'untracked.txt': 'u', 'name with space.md': 'n' }, ['a.txt', 'src/b.ts', 'name with space.md']);

    expect([...gitTrackedFiles(root)].sort()).toEqual(['a.txt', 'name with space.md', 'src/b.ts']);
  });

  it('is not steered by the GIT_ variables of a hook that runs it', () => {
    const root = repository({ 'a.txt': 'a' }, ['a.txt']);
    const other = repository({ 'z.txt': 'z' }, ['z.txt']);
    vi.stubEnv('GIT_DIR', join(other, '.git'));
    try {
      expect(gitTrackedFiles(root)).toEqual(['a.txt']);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('fails loudly outside a git work tree, so a check that needs the list cannot pass without it', () => {
    const outside = mkdtempSync(join(tmpdir(), 'tracked-files-none-'));
    directories.push(outside);

    expect(() => gitTrackedFiles(outside)).toThrow(/git ls-files failed in/u);
  });
});
