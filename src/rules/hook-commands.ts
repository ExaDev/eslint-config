import { join } from 'node:path';
import { listFileNames, type WorkspaceFs } from './workspace-fs';

/** A file's path relative to the repository root, with its text. */
export interface SourceFile {
  readonly path: string;
  readonly text: string;
}

/** One command line of a hook or workflow, with where it starts. */
export interface CommandLine {
  readonly file: string;
  // 1-based.
  readonly line: number;
  readonly text: string;
}

function indentOf(line: string): number {
  return line.length - line.trimStart().length;
}

// Lines whose trailing backslash continues them are joined into the line they continue, which is reported at the line it starts on; comments and blank lines are dropped.
function joinContinuations(lines: readonly string[], firstLine: number, file: string): readonly CommandLine[] {
  const joined: CommandLine[] = [];
  let pending = '';
  let pendingLine = firstLine;
  for (const [index, raw] of lines.entries()) {
    const trimmed = raw.trim();
    if (pending === '') pendingLine = firstLine + index;
    if (trimmed.endsWith('\\')) {
      pending += `${trimmed.slice(0, -1).trimEnd()} `;
      continue;
    }
    const text = `${pending}${trimmed}`;
    pending = '';
    if (text !== '' && !text.startsWith('#')) joined.push({ file, line: pendingLine, text });
  }

  return joined;
}

// The lines of the block scalar that follows the `run:` at `index`: every line more indented than the key, and the blank lines between them.
function blockScalarLines(lines: readonly string[], index: number, indent: number): readonly string[] {
  const block: string[] = [];
  for (const line of lines.slice(index + 1)) {
    if (line.trim() !== '' && indentOf(line) <= indent) break;
    block.push(line);
  }

  return block;
}

/**
 * The command lines of a file: for a husky hook, every line that is not a comment; for a workflow (`.yml` or `.yaml`), the lines of each `run:` value, whether plain, quoted or a `|` or `>` block scalar. Backslash continuations are joined. A `run:` written some other way (in flow style, behind an anchor) is not seen.
 */
export function commandLines(file: SourceFile): readonly CommandLine[] {
  const lines = file.text.split('\n');
  if (!/\.ya?ml$/u.test(file.path)) return joinContinuations(lines, 1, file.path);
  const found: CommandLine[] = [];
  let resumeAt = 0;
  for (const [index, line] of lines.entries()) {
    const match = index < resumeAt ? null : /^(\s*)(-\s+)?run:\s*(.*)$/u.exec(line);
    if (match === null) continue;
    // The indentation and the value always take part in a match, so their defaults only satisfy the type of an indexed read.
    const [, indent = '', dash = '', value = ''] = match;
    if (/^[>|][+-]?\d*$/u.test(value.trim())) {
      // The block ends at the first line indented no more than the `run` key, which sits after the dash of a list item.
      const block = blockScalarLines(lines, index, indent.length + dash.length);
      found.push(...joinContinuations(block, index + 2, file.path));
      resumeAt = index + block.length + 1;
    } else {
      found.push(...joinContinuations([value.trim().replace(/^(["'])(.*)\1$/u, '$2')], index + 1, file.path));
    }
  }

  return found;
}

function filesIn(fs: WorkspaceFs, root: string, directory: string, accept: (name: string) => boolean): readonly SourceFile[] {
  return listFileNames(fs, join(root, directory))
    .filter(accept)
    .sort()
    .map((name) => ({ path: `${directory}/${name}`, text: fs.readFileSync(join(root, directory, name)) }));
}

/**
 * The husky hooks (`.husky/<name>`, without the generated `.husky/_` directory and files starting with an underscore) and the workflow files (`.github/workflows/*.yml` and `*.yaml`) under `root`, each by its path relative to it. A repository with neither has none.
 */
export function readHookAndWorkflowFiles(fs: WorkspaceFs, root: string): readonly SourceFile[] {
  return [...filesIn(fs, root, '.husky', (name) => !name.startsWith('_')), ...filesIn(fs, root, '.github/workflows', (name) => /\.ya?ml$/u.test(name))];
}
