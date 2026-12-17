import { minimatch } from 'minimatch';
import { TURBO_DEFAULT, TURBO_ROOT_PREFIX } from './turbo-config-inputs';
import { TURBO_EXTENDS } from './turbo-json';

/**
 * Whether an `inputs` entry is a glob to check: a negation (`!glob`) and the tokens `$TURBO_DEFAULT$` and `$TURBO_EXTENDS$` are not.
 */
export function isCheckableInputGlob(entry: string): boolean {
  return !entry.startsWith('!') && entry !== TURBO_DEFAULT && entry !== TURBO_EXTENDS;
}

// The directory above `dir`, both relative to the repository root with forward slashes; the root itself is the empty string.
function parentDirectory(dir: string): string {
  return dir.includes('/') ? dir.slice(0, dir.lastIndexOf('/')) : '';
}

// Each leading `./` is the package directory itself and each leading `../` moves the base directory up one level.
function resolveBase(input: Readonly<{ base: string; glob: string }>): { base: string; glob: string } {
  if (input.glob.startsWith('./')) return resolveBase({ base: input.base, glob: input.glob.slice('./'.length) });
  if (input.glob.startsWith('../')) return resolveBase({ base: parentDirectory(input.base), glob: input.glob.slice('../'.length) });

  return input;
}

/**
 * Whether the `inputs` glob of a task run in the package at `packageDir` (relative to the repository root, `''` for the root package) matches at least one of the `tracked` paths (relative to the repository root). A glob is relative to the package, or to the repository root behind `$TURBO_ROOT$/`; `./` and `../` segments are resolved. Matching is minimatch with `dot: true`, and a glob also selects everything beneath a directory it names, so `src` counts as its files.
 */
export function inputGlobMatches(input: Readonly<{ glob: string; packageDir: string; tracked: readonly string[] }>): boolean {
  const { glob, packageDir, tracked } = input;
  const rooted = glob.startsWith(TURBO_ROOT_PREFIX);
  const resolved = resolveBase({ base: rooted ? '' : packageDir, glob: rooted ? glob.slice(TURBO_ROOT_PREFIX.length) : glob });
  const prefix = resolved.base === '' ? '' : `${resolved.base}/`;

  return tracked.some((path) => {
    if (!path.startsWith(prefix)) return false;
    const relative = path.slice(prefix.length);

    return minimatch(relative, resolved.glob, { dot: true }) || minimatch(relative, `${resolved.glob}/**`, { dot: true });
  });
}
