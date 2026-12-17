import type { JSONRuleDefinition, JSONRuleVisitor } from '@eslint/json';
import { turboOptionsSchema, type TurboOptions } from './turbo-options';

export type TurboTaskInputsMessageIds = 'missingInputs' | 'emptyInputs';

export type TurboTaskInputsRuleDefinition = JSONRuleDefinition<{
  RuleOptions: [TurboOptions];
  MessageIds: TurboTaskInputsMessageIds;
}>;

/**
 * Stub, replaced when the rule is implemented.
 */
export function createTurboTaskInputsRule(): TurboTaskInputsRuleDefinition {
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
    create() {
      return {} satisfies JSONRuleVisitor;
    },
  };
}

export default createTurboTaskInputsRule();
