import { runAgent } from './agent/run-agent.ts';
import { NotFoundError } from './domain.ts';
import type { Appointments, Business, Conversations, LanguageModel } from './ports.ts';

const HISTORY_LIMIT = 20;

export interface IncomingMessage {
  phone: string;
  text: string;
}

export interface HandledMessage {
  reply: string | null;
  handedOff: boolean;
}

export interface ReceptionistDependencies {
  model: LanguageModel;
  business: Business;
  appointments: Appointments;
  conversations: Conversations;
  now: () => Date;
}

export function createHandleIncomingMessage(deps: ReceptionistDependencies) {
  return async function handleIncomingMessage(
    tenantId: string,
    message: IncomingMessage,
  ): Promise<HandledMessage> {
    const tenant = await deps.business.tenant(tenantId);
    if (!tenant) throw new NotFoundError(`Tenant ${tenantId} not found.`);

    const conversation = await deps.conversations.open(tenantId, message.phone);
    await deps.conversations.addMessage(conversation, { author: 'contact', body: message.text });
    if (conversation.status !== 'bot') return { reply: null, handedOff: true };

    const reply = await runAgent({
      model: deps.model,
      tenant,
      history: await deps.conversations.recentMessages(conversation, HISTORY_LIMIT),
      now: deps.now(),
      tools: { ...deps, conversation },
    });

    await deps.conversations.addMessage(conversation, {
      author: 'bot',
      body: reply.text,
      ...reply.usage,
    });
    return { reply: reply.text, handedOff: conversation.status !== 'bot' };
  };
}
