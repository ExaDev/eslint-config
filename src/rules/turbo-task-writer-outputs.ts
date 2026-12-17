import { dirname, relative, resolve, sep } from 'node:path';
import type { JSONRuleDefinition, JSONRuleVisitor } from '@eslint/json';
import type { ObjectNode } from '@humanwhocodes/momoa';
import { parseJsonc } from './jsonc';
import { expandScript, writesFiles } from './script-writes';
import { implementingScripts, isExemptTask, type TaskImplementation } from './turbo-checks';
import { baseTaskName, findTurboRoot, mergeTask, readTurboJson } from './turbo-json';
import { loadTurboOptions, turboOptionsSchema, type TurboOptions } from './turbo-options';
import { readTaskEntries, type TurboRuleDeps } from './turbo-rule-support';
import { listTurboPackages, type TurboPackage } from './turbo-workspace';
import { realWorkspaceFs } from './workspace-fs';

export type TurboTaskWriterOutputsMessageIds = 'writerWithoutOutputs' | 'listedWriterWithoutOutputs';

export type TurboTaskWriterOutputsRuleDefinition = JSONRuleDefinition<{
  RuleOptions: [TurboOptions];
  MessageIds: TurboTaskWriterOutputsMessageIds;
}>;

// The commands the scripts that implement a task run, each script expanded through the package scripts it calls.
function commandsOf(implementations: readonly TaskImplementation[]): readonly string[] {
  return implementations.flatMap(({ pkg, command }) => expandScript(command, pkg.scripts).map((expanded) => expanded.text));
}

// The first command among the task's scripts that visibly writes files.
function firstWriter(implementations: readonly TaskImplementation[]): string | undefined {
  return implementations
    .flatMap(({ pkg, command }) => expandScript(command, pkg.scripts))
    .find((expanded) => writesFiles(expanded.words))?.text;
}

// The scripts that implement the task `key` of the turbo.json being linted: those the root configuration's key names for the root file, and the script of the package the file sits in for a package's own file.
function implementationsOf(input: Readonly<{ key: string; packages: Readonly<{ root: TurboPackage; members: readonly TurboPackage[] }>; ownDir: string | undefined }>): readonly TaskImplementation[] {
  const { key, packages, ownDir } = input;
  if (ownDir === undefined) return implementingScripts(key, packages);
  const own = packages.members.find((member) => member.dir === ownDir);
  const command = own?.scripts.get(baseTaskName(key));

  return own === undefined || command === undefined ? [] : [{ pkg: own, command }];
}

/**
 * Requires a task whose script writes files to list them in `outputs`. Only an explicitly empty `"outputs": []` is reported, on a cached task whose script visibly writes: a bundler or compiler (`next build`, `vite build`, `esbuild`, `parcel`, `rollup`, `tsdown`, `tsup`, `webpack`), `tsc` without `--noEmit`, `cp`, `mkdir`, `mv`, `tee` or `touch`, or a redirection into a file, found through the package scripts it calls. A task with no `outputs` key is `turbo-task-outputs`' to report, so each task is reported once. A script that writes from inside a program the command line does not show (`jiti scripts/generate.ts`) is named under `writerTasks`, each with the reason it writes. A task that sets `cache: false`, or is named in `exemptTasks`, is not reported. In a package's turbo.json the script is the package's own and the task is checked as merged over the root's entry. Off unless `requireWriterOutputs` is set. Diagnostics land on the task's key.
 */
export function createTurboTaskWriterOutputsRule(deps: TurboRuleDeps = {}): TurboTaskWriterOutputsRuleDefinition {
  const { fs = realWorkspaceFs } = deps;

  return {
    meta: {
      type: 'problem',
      languages: ['json/json', 'json/jsonc'],
      schema: [turboOptionsSchema],
      docs: {
        recommended: false,
        description: 'Require a turbo task whose script writes files to list them in a non-empty outputs.',
        url: 'https://github.com/ExaDev/eslint-config/blob/main/src/rules/turbo-task-writer-outputs.ts',
      },
      messages: {
        writerWithoutOutputs: 'Task "{{task}}" states "outputs": [] but its script writes files ("{{command}}"), so a cache hit would not restore them. List what it writes.',
        listedWriterWithoutOutputs: 'Task "{{task}}" is listed under "writerTasks" but states "outputs": [], so a cache hit would not restore what "{{command}}" writes. List what it writes.',
      },
    },
    create(context) {
      const options = loadTurboOptions(context.options[0]);
      if (!options.requireWriterOutputs) return {};

      return {
        Object(node: ObjectNode, parent) {
          if (parent?.type !== 'Document') return;

          const config = readTurboJson(parseJsonc(context.sourceCode.text, context.filename), context.filename);
          const dir = dirname(resolve(context.filename));
          const root = findTurboRoot(fs, dir, options.root);
          if (root === undefined || relative(root.dir, dir).split(sep)[0] === '..') return;
          const packages = listTurboPackages(fs, root.dir, options.packages);
          const ownDir = config.extends === undefined ? undefined : relative(root.dir, dir).split(sep).join('/');
          for (const { key, member, task } of readTaskEntries(node, config.tasks)) {
            if (isExemptTask(key, options.exemptTasks) || task.outputs?.length !== 0) continue;
            if (mergeTask(config.extends === undefined ? undefined : root.turbo.tasks.get(key), task).cache === false) continue;
            const implementations = implementationsOf({ key, packages, ownDir });
            const writer = firstWriter(implementations);
            const listed = options.writerTasks.has(key) || options.writerTasks.has(baseTaskName(key));
            const command = writer ?? (listed ? commandsOf(implementations)[0] : undefined);
            if (command === undefined) continue;
            context.report({ loc: member.name.loc, messageId: writer === undefined ? 'listedWriterWithoutOutputs' : 'writerWithoutOutputs', data: { task: key, command } });
          }
        },
      } satisfies JSONRuleVisitor;
    },
  };
}

export default createTurboTaskWriterOutputsRule();
