import type { JSONRuleDefinition, JSONRuleVisitor } from '@eslint/json';
import { turboOptionsSchema, type TurboOptions } from './turbo-options';

export type TurboScriptsRunThroughTurboMessageIds = 'bareScript' | 'scriptWithoutTask' | 'staleBareScript';

export type TurboScriptsRunThroughTurboRuleDefinition = JSONRuleDefinition<{
  RuleOptions: [TurboOptions];
  MessageIds: TurboScriptsRunThroughTurboMessageIds;
}>;

/**
 * Stub, replaced when the rule is implemented.
 */
export function createTurboScriptsRunThroughTurboRule(): TurboScriptsRunThroughTurboRuleDefinition {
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
    create() {
      return {} satisfies JSONRuleVisitor;
    },
  };
}

export default createTurboScriptsRunThroughTurboRule();
