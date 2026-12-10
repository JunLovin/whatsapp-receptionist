import type { StoredMessage, Tenant, TokenUsage } from '../domain.ts';
import type { LanguageModel, ModelMessage } from '../ports.ts';
import { buildContext, buildSystemPrompt } from './system-prompt.ts';
import { handOff, runTool, type ToolContext, toolDefinitions } from './tools.ts';

const MAX_MODEL_CALLS = 6;

export const FALLBACK_REPLY =
  'Disculpa, no pude resolver tu mensaje. Te comunico con alguien del equipo.';

export interface AgentInput {
  model: LanguageModel;
  tenant: Tenant;
  history: StoredMessage[];
  now: Date;
  tools: ToolContext;
}

export interface AgentReply {
  text: string;
  usage: TokenUsage;
}

export async function runAgent({ model, tenant, history, now, tools }: AgentInput) {
  const system = buildSystemPrompt(tenant);
  const context = buildContext(tenant, now);
  const messages = toModelMessages(history);
  const usage: TokenUsage = { inputTokens: 0, outputTokens: 0, costUsd: 0 };

  for (let call = 0; call < MAX_MODEL_CALLS; call++) {
    const turn = await model.respond({
      model: tenant.model,
      system,
      context,
      tools: toolDefinitions,
      messages,
    });
    usage.inputTokens += turn.usage.inputTokens;
    usage.outputTokens += turn.usage.outputTokens;
    usage.costUsd =
      usage.costUsd === undefined || turn.usage.costUsd === undefined
        ? undefined
        : usage.costUsd + turn.usage.costUsd;

    if (turn.stopReason === 'tool_use') {
      messages.push({ role: 'model_turn', turn });
      const results = await Promise.all(
        turn.blocks.flatMap((block) => (block.type === 'tool_call' ? [runTool(block, tools)] : [])),
      );
      messages.push({ role: 'tool_results', results });
      continue;
    }

    const text = turn.blocks
      .flatMap((block) => (block.type === 'text' ? [block.text] : []))
      .join('\n')
      .trim();
    if (turn.stopReason === 'end_turn' && text) return { text, usage } satisfies AgentReply;
    break;
  }

  await handOff(tools, 'El asistente no supo responder.');
  return { text: FALLBACK_REPLY, usage } satisfies AgentReply;
}

function toModelMessages(history: StoredMessage[]): ModelMessage[] {
  const firstFromContact = history.findIndex((message) => message.author === 'contact');
  return history.slice(Math.max(firstFromContact, 0)).map((message) => ({
    role: message.author === 'contact' ? 'user' : 'assistant',
    text: message.body,
  }));
}
