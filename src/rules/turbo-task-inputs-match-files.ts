import type { JSONRuleDefinition, JSONRuleVisitor } from '@eslint/json';
import { turboOptionsSchema, type TurboOptions } from './turbo-options';

export type TurboTaskInputsMatchFilesMessageIds = 'deadGlob';

export type TurboTaskInputsMatchFilesRuleDefinition = JSONRuleDefinition<{
  RuleOptions: [TurboOptions];
  MessageIds: TurboTaskInputsMatchFilesMessageIds;
}>;

/**
 * Stub, replaced when the rule is implemented.
 */
export function createTurboTaskInputsMatchFilesRule(): TurboTaskInputsMatchFilesRuleDefinition {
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
    create() {
      return {} satisfies JSONRuleVisitor;
    },
  };
}

export default createTurboTaskInputsMatchFilesRule();
