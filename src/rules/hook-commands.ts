/** A file's path relative to the repository root, with its text. */
export interface SourceFile {
  readonly path: string;
  readonly text: string;
}

/** One command line of a hook or workflow, with where it is. */
export interface CommandLine {
  readonly file: string;
  readonly line: number;
  readonly text: string;
}

/** Stub, replaced when the helpers are implemented. */
export function commandLines(): readonly CommandLine[] {
  return [];
}

/** Stub, replaced when the helpers are implemented. */
export function readHookAndWorkflowFiles(): readonly SourceFile[] {
  return [];
}
