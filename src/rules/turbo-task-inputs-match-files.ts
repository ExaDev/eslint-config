import { dirname, relative, resolve, sep } from 'node:path';
import type { JSONRuleDefinition, JSONRuleVisitor } from '@eslint/json';
import type { ObjectNode, StringNode } from '@humanwhocodes/momoa';
import { getMemberKeyName } from './json-member-key';
import { inputGlobMatches, isCheckableInputGlob } from './input-globs';
import { parseJsonc } from './jsonc';
import { implementingScripts, isExemptTask } from './turbo-checks';
import { findTurboRoot, readTurboJson } from './turbo-json';
import { loadTurboOptions, turboOptionsSchema, type TurboOptions } from './turbo-options';
import { readTaskEntries, type TaskEntry, type TurboRuleDeps } from './turbo-rule-support';
import { listTurboPackages } from './turbo-workspace';
import { gitTrackedFiles } from './tracked-files';
import { realWorkspaceFs } from './workspace-fs';

export type TurboTaskInputsMatchFilesMessageIds = 'deadGlob';

export type TurboTaskInputsMatchFilesRuleDefinition = JSONRuleDefinition<{
  RuleOptions: [TurboOptions];
  MessageIds: TurboTaskInputsMatchFilesMessageIds;
}>;

// The string nodes of the task's own `inputs` array, which is where a diagnostic about one glob lands.
function inputNodes(entry: TaskEntry): readonly StringNode[] {
  if (entry.member.value.type !== 'Object') return [];
  const inputs = entry.member.value.members.find((member) => getMemberKeyName(member) === 'inputs')?.value;
  if (inputs?.type !== 'Array') return [];

  return inputs.elements.flatMap((element) => (element.value.type === 'String' ? [element.value] : []));
}

/**
 * Requires every `inputs` glob of a task to match at least one file git tracks (the index, `git ls-files --cached`), so a glob that is mistyped, or left behind when files move, does not hash nothing without anyone noticing. A glob is relative to the package running the task, or to the repository root behind `$TURBO_ROOT$/`; in the root turbo.json it must match in at least one of the packages whose script implements the task, and in a package's turbo.json in that package. Negations (`!glob`) and the tokens `$TURBO_DEFAULT$` and `$TURBO_EXTENDS$` are not checked, and a task no package implements is skipped, since the glob has no package to be relative to. Matching is minimatch with `dot: true`. The tracked files are read once per linted turbo.json and only when it has a glob to check; the rule throws outside a git work tree. ESLint's `--cache` keys on the file and configuration, not on the tracked files, so clear the cache after adding or removing files an `inputs` glob names. Off unless `requireMatchingInputs` is set. Diagnostics land on the glob.
 */
export function createTurboTaskInputsMatchFilesRule(deps: TurboRuleDeps = {}): TurboTaskInputsMatchFilesRuleDefinition {
  const { fs = realWorkspaceFs, trackedFiles = gitTrackedFiles } = deps;

  return {
    meta: {
      type: 'problem',
      languages: ['json/json', 'json/jsonc'],
      schema: [turboOptionsSchema],
      docs: {
        recommended: false,
        description: 'Require every inputs glob of a turbo task to match a file git tracks.',
        url: 'https://github.com/ExaDev/eslint-config/blob/main/src/rules/turbo-task-inputs-match-files.ts',
      },
      messages: {
        deadGlob: 'The "inputs" glob "{{glob}}" of task "{{task}}" matches no file git tracks, so it hashes nothing. Fix it or remove it.',
      },
    },
    create(context) {
      const options = loadTurboOptions(context.options[0]);
      if (!options.requireMatchingInputs) return {};

      return {
        Object(node: ObjectNode, parent) {
          if (parent?.type !== 'Document') return;

          const config = readTurboJson(parseJsonc(context.sourceCode.text, context.filename), context.filename);
          const dir = dirname(resolve(context.filename));
          const root = findTurboRoot(fs, dir, options.root);
          if (root === undefined || relative(root.dir, dir).split(sep)[0] === '..') return;
          const checked = readTaskEntries(node, config.tasks).flatMap((entry) => (isExemptTask(entry.key, options.exemptTasks) ? [] : inputNodes(entry).filter((glob) => isCheckableInputGlob(glob.value)).map((glob) => ({ entry, glob }))));
          if (checked.length === 0) return;

          const packages = listTurboPackages(fs, root.dir, options.packages);
          const tracked = trackedFiles(root.dir);
          const ownDir = config.extends === undefined ? undefined : relative(root.dir, dir).split(sep).join('/');
          for (const { entry, glob } of checked) {
            const dirs = ownDir === undefined ? implementingScripts(entry.key, packages).map(({ pkg }) => pkg.dir) : [ownDir];
            if (dirs.length === 0 || dirs.some((packageDir) => inputGlobMatches({ glob: glob.value, packageDir, tracked }))) continue;
            context.report({ loc: glob.loc, messageId: 'deadGlob', data: { glob: glob.value, task: entry.key } });
          }
        },
      } satisfies JSONRuleVisitor;
    },
  };
}

export default createTurboTaskInputsMatchFilesRule();
