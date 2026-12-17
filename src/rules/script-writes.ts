import { splitCommands, tokenizeCommand } from './command-tokens';
import { packageScriptCalled } from './turbo-commands';

/** One command of a script: as written, and as the comparable words `tokenizeCommand` reads from it. */
export interface ScriptCommand {
  readonly text: string;
  readonly words: readonly string[];
}

/**
 * The commands a command line runs, with each package script it calls (`pnpm build`, `npm run build`, `yarn build`, `bun run build`) replaced by that script's own commands, recursively. A script is expanded once along any path, so a script that calls itself ends there. Commands are split at `&&`, `||`, `;` and `|`, and each keeps the text it was written with.
 */
export function expandScript(command: string, scripts: ReadonlyMap<string, string>, seen: ReadonlySet<string> = new Set()): readonly ScriptCommand[] {
  return splitCommands(command).flatMap((text) => {
    const words = tokenizeCommand(text);
    const called = packageScriptCalled(words, scripts);
    if (called === undefined) return [{ text, words }];
    const body = scripts.get(called);
    if (body === undefined) throw new Error(`Unreachable: packageScriptCalled named "${called}", which is not among the scripts it was given.`);

    return seen.has(called) ? [] : expandScript(body, scripts, new Set([...seen, called]));
  });
}

// Built per call, not held in a module constant: a module-level mutation is a static mutant that a test runner cannot switch on and off per test.
function emitters(): readonly string[] {
  return ['esbuild', 'parcel', 'rollup', 'tsdown', 'tsup', 'webpack'];
}

function fileCommands(): readonly string[] {
  return ['cp', 'mkdir', 'mv', 'tee', 'touch'];
}

// The words of a command without its launcher: leading `NAME=value` words, and a `pnpm exec`, `pnpm dlx`, `npm exec` or `npx` prefix.
function withoutLauncher(words: readonly string[]): readonly string[] {
  const start = words.findIndex((word) => !/^\w+=/u.test(word));
  const rest = start === -1 ? [] : words.slice(start);
  const [tool, second] = rest;
  if ((tool === 'pnpm' || tool === 'npm') && second !== undefined && ['dlx', 'exec'].includes(second)) return rest.slice(2);

  return tool === 'npx' ? rest.slice(1) : rest;
}

// Whether a command redirects its output into a file: `>` or `>>` (after an optional descriptor number) followed by a target other than `/dev/null` or another descriptor.
function redirectsToFile(words: readonly string[]): boolean {
  return words.some((word, index) => {
    const bare = /^\d?>>?$/u.test(word);
    const attached = /^\d?>>?(?<target>[^&>].*)$/u.exec(word)?.groups?.['target'];
    const target = bare ? words[index + 1] : attached;

    return target !== undefined && target !== '/dev/null' && !target.startsWith('&');
  });
}

/**
 * Whether one command writes files, judged from its words alone: a bundler or compiler (`next build`, `vite build`, `esbuild`, `parcel`, `rollup`, `tsdown`, `tsup`, `webpack`), `tsc` without `--noEmit`, a shell file command (`cp`, `mkdir`, `mv`, `tee`, `touch`) or a redirection into a file other than `/dev/null`. Leading `NAME=value` words and a `pnpm exec`, `pnpm dlx`, `npm exec` or `npx` prefix are skipped. A program that writes from inside its own code (`jiti scripts/generate.ts`) is not seen, which is what the `writerTasks` option is for.
 */
export function writesFiles(words: readonly string[]): boolean {
  const [tool, subcommand] = withoutLauncher(words);
  if ((tool === 'next' || tool === 'vite') && subcommand === 'build') return true;
  if (tool === 'tsc') return !words.includes('--noEmit');

  return (tool !== undefined && (emitters().includes(tool) || fileCommands().includes(tool))) || redirectsToFile(words);
}
