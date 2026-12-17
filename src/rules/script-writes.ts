/** A command of a script: as written, and as comparable words. */
export interface ScriptCommand {
  readonly text: string;
  readonly words: readonly string[];
}

/** Stub, replaced when the helpers are implemented. */
export function expandScript(): readonly ScriptCommand[] {
  return [];
}

/** Stub, replaced when the helpers are implemented. */
export function writesFiles(): boolean {
  return false;
}
