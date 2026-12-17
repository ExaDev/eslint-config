import { spawnSync } from 'node:child_process';

// A repository's whole file list, as one string.
const MAX_LISTING_BYTES = 268_435_456;

/**
 * The paths git tracks under `root` (`git ls-files --cached`, the index), relative to it with forward slashes. The `GIT_` variables of the calling process are dropped: a git hook sets `GIT_DIR` and `GIT_INDEX_FILE`, which would make the listing describe the hook's repository instead of `root`. Throws when `root` is not inside a git work tree or git cannot run, since a check that needs the list must not pass without it.
 */
export function gitTrackedFiles(root: string): readonly string[] {
  const environment = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
  const run = spawnSync('git', ['ls-files', '-z', '--cached'], { cwd: root, encoding: 'utf8', env: environment, maxBuffer: MAX_LISTING_BYTES });
  if (run.status !== 0) throw new Error(`@exadev/eslint-config: git ls-files failed in ${root}: ${run.error === undefined ? run.stderr : run.error.message}`);

  return run.stdout.split('\0').filter((path) => path !== '');
}
