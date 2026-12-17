import type { JSONRuleDefinition, JSONRuleVisitor } from '@eslint/json';
import { turboOptionsSchema, type TurboOptions } from './turbo-options';

export type TurboTaskWriterOutputsMessageIds = 'writerWithoutOutputs' | 'listedWriterWithoutOutputs';

export type TurboTaskWriterOutputsRuleDefinition = JSONRuleDefinition<{
  RuleOptions: [TurboOptions];
  MessageIds: TurboTaskWriterOutputsMessageIds;
}>;

/**
 * Stub, replaced when the rule is implemented.
 */
export function createTurboTaskWriterOutputsRule(): TurboTaskWriterOutputsRuleDefinition {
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
    create() {
      return {} satisfies JSONRuleVisitor;
    },
  };
}

export default createTurboTaskWriterOutputsRule();
