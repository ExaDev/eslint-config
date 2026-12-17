import { dirname, resolve } from 'node:path';
import type { JSONRuleDefinition, JSONRuleVisitor } from '@eslint/json';
import type { ObjectNode } from '@humanwhocodes/momoa';
import { parseJsonc } from './jsonc';
import { isExemptTask } from './turbo-checks';
import { findTurboRoot, isGraphOnly, mergeTask, readTurboJson, type TurboTask } from './turbo-json';
import { loadTurboOptions, turboOptionsSchema, type TurboOptions } from './turbo-options';
import { readTaskEntries, type TurboRuleDeps } from './turbo-rule-support';
import { realWorkspaceFs } from './workspace-fs';

export type TurboTaskInputsMessageIds = 'missingInputs' | 'emptyInputs';

export type TurboTaskInputsRuleDefinition = JSONRuleDefinition<{
  RuleOptions: [TurboOptions];
  MessageIds: TurboTaskInputsMessageIds;
}>;

// The problem with the cache key of a task as merged over the root entry it extends: uncached and graph-only tasks hash nothing worth listing.
function inputsProblem(task: TurboTask): TurboTaskInputsMessageIds | undefined {
  if (task.cache === false || isGraphOnly(task)) return undefined;
  if (task.inputs === undefined) return 'missingInputs';

  return task.inputs.length === 0 ? 'emptyInputs' : undefined;
}

/**
 * Requires every cached task in turbo.json to declare `inputs`, so the files that decide whether its cached result is still valid are stated and not inferred from everything in the package. `["$TURBO_DEFAULT$"]` states that the task reads the package's own tracked files, and a list may add to it. A task that sets `cache: false`, or that only wires other tasks together (nothing beyond `dependsOn` and `description`), is exempt, as is any task named in `exemptTasks`. An empty list is reported on its own, since it names no file. In a package's turbo.json, which extends the root, a task is checked as merged over the root's entry of the same name, and only when the root's entry is not already reported itself. Off unless `requireInputs` is set. Diagnostics land on the task's key.
 */
export function createTurboTaskInputsRule(deps: TurboRuleDeps = {}): TurboTaskInputsRuleDefinition {
  const { fs = realWorkspaceFs } = deps;

  return {
    meta: {
      type: 'problem',
      languages: ['json/json', 'json/jsonc'],
      schema: [turboOptionsSchema],
      docs: {
        recommended: false,
        description: 'Require every cached turbo task to declare the files it reads in inputs.',
        url: 'https://github.com/ExaDev/eslint-config/blob/main/src/rules/turbo-task-inputs.ts',
      },
      messages: {
        missingInputs: 'Task "{{task}}" declares no "inputs", so turbo hashes every file in its package and an edit anywhere in it reruns the task. List the files it reads, or "$TURBO_DEFAULT$" if it reads them all.',
        emptyInputs: 'Task "{{task}}" has an empty "inputs", which lists no file it reads, so a change to its files restores a stale result. List the files it reads, or "$TURBO_DEFAULT$" if it reads them all.',
      },
    },
    create(context) {
      const options = loadTurboOptions(context.options[0]);
      if (!options.requireInputs) return {};

      return {
        Object(node: ObjectNode, parent) {
          if (parent?.type !== 'Document') return;

          const config = readTurboJson(parseJsonc(context.sourceCode.text, context.filename), context.filename);
          const rootTasks = config.extends === undefined ? undefined : findTurboRoot(fs, dirname(resolve(context.filename)), options.root)?.turbo.tasks;
          for (const { key, member, task } of readTaskEntries(node, config.tasks)) {
            if (isExemptTask(key, options.exemptTasks)) continue;
            const inherited = rootTasks?.get(key);
            const problem = inputsProblem(mergeTask(inherited, task));
            const inheritedProblem = inherited === undefined ? undefined : inputsProblem(inherited);
            if (problem !== undefined && problem !== inheritedProblem) context.report({ loc: member.name.loc, messageId: problem, data: { task: key } });
          }
        },
      } satisfies JSONRuleVisitor;
    },
  };
}

export default createTurboTaskInputsRule();
