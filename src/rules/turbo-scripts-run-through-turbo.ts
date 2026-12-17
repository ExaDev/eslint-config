import { dirname, resolve } from 'node:path';
import type { JSONRuleDefinition, JSONRuleVisitor } from '@eslint/json';
import type { ObjectNode } from '@humanwhocodes/momoa';
import { splitCommands, tokenizeCommand } from './command-tokens';
import { commandLines, readHookAndWorkflowFiles } from './hook-commands';
import { parseJsonc } from './jsonc';
import { expandScript } from './script-writes';
import { baseTaskName, findTurboRoot, readTurboJson } from './turbo-json';
import { packageScriptCalled, runsTurbo } from './turbo-commands';
import { loadTurboOptions, turboOptionsSchema, type TurboOptions } from './turbo-options';
import type { TurboRuleDeps } from './turbo-rule-support';
import { listTurboPackages } from './turbo-workspace';
import { realWorkspaceFs } from './workspace-fs';

export type TurboScriptsRunThroughTurboMessageIds = 'bareScript' | 'scriptWithoutTask' | 'staleBareScript';

export type TurboScriptsRunThroughTurboRuleDefinition = JSONRuleDefinition<{
  RuleOptions: [TurboOptions];
  MessageIds: TurboScriptsRunThroughTurboMessageIds;
}>;

/**
 * Requires the package scripts that husky hooks and workflow `run:` steps call to reach turbo, so a hook, CI and a developer share one cache and one task graph. Each command of a hook (`.husky/<name>`, not the generated `.husky/_`) or workflow (`.github/workflows/*.yml` and `*.yaml`) that calls a root package script through a package manager (`pnpm lint`, `pnpm run lint`, `yarn lint`, `npm run lint`, `bun run lint`) is checked. A script that reaches turbo, directly or through the scripts it calls (`"lint": "turbo run _lint"`), is compliant; one that does not is reported as `bareScript` when turbo.json has a task of that name and as `scriptWithoutTask` when it has none. A script that cannot reach turbo by design is listed under `bareScripts` with the reason, and an entry no hook or workflow runs is reported as stale. Only the root turbo.json is checked, since the hooks and workflows belong to the repository. Hooks and workflows are read as text, so a command built at runtime, or a `run:` written in flow style, is not seen. Off unless `requireTurboInvocation` is set. A diagnostic on a hook or workflow line lands on the document, since the line is in another file, and names the file and line.
 */
export function createTurboScriptsRunThroughTurboRule(deps: TurboRuleDeps = {}): TurboScriptsRunThroughTurboRuleDefinition {
  const { fs = realWorkspaceFs } = deps;

  return {
    meta: {
      type: 'problem',
      languages: ['json/json', 'json/jsonc'],
      schema: [turboOptionsSchema],
      docs: {
        recommended: false,
        description: 'Require the package scripts that husky hooks and workflows run to reach turbo, so they share its cache.',
        url: 'https://github.com/ExaDev/eslint-config/blob/main/src/rules/turbo-scripts-run-through-turbo.ts',
      },
      messages: {
        bareScript:
          '{{file}}:{{line}} runs "{{script}}" without turbo, although turbo.json has a task of that name. Run it as "turbo run {{script}}", or through a script that does, so the hook and CI share its cache; or list the script under "bareScripts" with the reason.',
        scriptWithoutTask:
          '{{file}}:{{line}} runs the script "{{script}}", which has no task in turbo.json and does not reach turbo. Add the task and run it through turbo, or list the script under "bareScripts" with the reason.',
        staleBareScript: 'The script "{{script}}" is listed under "bareScripts" but no hook or workflow runs it through a package manager; remove the entry.',
      },
    },
    create(context) {
      const options = loadTurboOptions(context.options[0]);
      if (!options.requireTurboInvocation) return {};

      return {
        Object(node: ObjectNode, parent) {
          if (parent?.type !== 'Document') return;

          const config = readTurboJson(parseJsonc(context.sourceCode.text, context.filename), context.filename);
          const dir = dirname(resolve(context.filename));
          if (config.extends !== undefined || findTurboRoot(fs, dir, options.root)?.dir !== dir) return;

          const { root } = listTurboPackages(fs, dir, options.packages);
          const taskNames = new Set([...config.tasks.keys()].map(baseTaskName));
          const reachesTurbo = (script: string): boolean => expandScript(root.scripts.get(script) ?? '', root.scripts).some((command) => runsTurbo(command.text));
          const run = new Set<string>();
          for (const line of readHookAndWorkflowFiles(fs, dir).flatMap(commandLines)) {
            for (const command of splitCommands(line.text)) {
              const script = packageScriptCalled(tokenizeCommand(command), root.scripts);
              if (script === undefined) continue;
              run.add(script);
              if (options.bareScripts.has(script) || reachesTurbo(script)) continue;
              context.report({ loc: node.loc, messageId: taskNames.has(script) ? 'bareScript' : 'scriptWithoutTask', data: { file: line.file, line: line.line, script } });
            }
          }
          for (const script of options.bareScripts) if (!run.has(script)) context.report({ loc: node.loc, messageId: 'staleBareScript', data: { script } });
        },
      } satisfies JSONRuleVisitor;
    },
  };
}

export default createTurboScriptsRunThroughTurboRule();
