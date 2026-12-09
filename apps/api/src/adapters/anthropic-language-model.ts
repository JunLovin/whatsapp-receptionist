import Anthropic from '@anthropic-ai/sdk';
import type { LanguageModel, ModelMessage, ModelTurn } from '@receptionist/core';

const MAX_TOKENS = 4096;

export function anthropicLanguageModel(client = new Anthropic()): LanguageModel {
  return {
    async respond({ model, system, context, tools, messages }) {
      const response = await client.messages.create({
        model,
        max_tokens: MAX_TOKENS,
        output_config: { effort: 'low' },
        cache_control: { type: 'ephemeral' },
        system: [
          { type: 'text', text: system, cache_control: { type: 'ephemeral' } },
          { type: 'text', text: context },
        ],
        tools: tools.map((tool) => ({
          name: tool.name,
          description: tool.description,
          input_schema: tool.inputSchema as Anthropic.Tool.InputSchema,
          strict: true,
        })),
        messages: messages.map(toParam),
      });

      return {
        blocks: response.content.flatMap((block): ModelTurn['blocks'] => {
          if (block.type === 'text') return [{ type: 'text', text: block.text }];
          if (block.type === 'tool_use') {
            return [
              {
                type: 'tool_call',
                id: block.id,
                name: block.name,
                input: block.input as Record<string, unknown>,
              },
            ];
          }
          return [];
        }),
        stopReason: stopReason(response.stop_reason),
        usage: {
          inputTokens:
            response.usage.input_tokens +
            (response.usage.cache_creation_input_tokens ?? 0) +
            (response.usage.cache_read_input_tokens ?? 0),
          outputTokens: response.usage.output_tokens,
        },
        raw: response.content,
      };
    },
  };
}

function toParam(message: ModelMessage): Anthropic.MessageParam {
  switch (message.role) {
    case 'user':
    case 'assistant':
      return { role: message.role, content: message.text };
    case 'model_turn':
      return { role: 'assistant', content: message.turn.raw as Anthropic.ContentBlock[] };
    case 'tool_results':
      return {
        role: 'user',
        content: message.results.map((result) => ({
          type: 'tool_result',
          tool_use_id: result.callId,
          content: result.content,
          is_error: result.isError,
        })),
      };
  }
}

function stopReason(reason: Anthropic.StopReason | null): ModelTurn['stopReason'] {
  switch (reason) {
    case 'end_turn':
    case 'tool_use':
    case 'max_tokens':
    case 'refusal':
      return reason;
    default:
      return 'other';
  }
}
