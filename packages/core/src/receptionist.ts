import { runAgent } from './agent/run-agent.ts';
import { type MessageCategory, NotFoundError } from './domain.ts';
import type {
  Appointments,
  Business,
  ConversationContact,
  Conversations,
  LanguageModel,
} from './ports.ts';

const HISTORY_LIMIT = 20;

export interface IncomingMessage {
  phone: string;
  text: string;
  externalId?: string;
}

export interface HandledMessage {
  reply: string | null;
  handedOff: boolean;
}

export interface ReplyOptions {
  category?: MessageCategory;
  deliver?: (text: string) => Promise<void>;
}

export interface ReceptionistDependencies {
  model: LanguageModel;
  business: Business;
  appointments: Appointments;
  conversations: Conversations;
  now: () => Date;
}

export function createReceptionist(deps: ReceptionistDependencies) {
  async function tenantOrThrow(tenantId: string) {
    const tenant = await deps.business.tenant(tenantId);
    if (!tenant) throw new NotFoundError(`Tenant ${tenantId} not found.`);
    return tenant;
  }

  async function recordIncomingMessage(tenantId: string, message: IncomingMessage) {
    await tenantOrThrow(tenantId);
    const conversation = await deps.conversations.open(tenantId, message.phone);
    const id = await deps.conversations.addMessage(conversation, {
      author: 'contact',
      body: message.text,
      externalId: message.externalId,
    });
    return { recorded: id !== null };
  }

  async function replyToContact(
    tenantId: string,
    phone: string,
    options: ReplyOptions = {},
  ): Promise<HandledMessage> {
    const tenant = await tenantOrThrow(tenantId);
    const conversation = await deps.conversations.open(tenantId, phone);
    if (conversation.status !== 'bot') return { reply: null, handedOff: true };

    const history = await deps.conversations.recentMessages(conversation, HISTORY_LIMIT);
    if (history.at(-1)?.author !== 'contact') return { reply: null, handedOff: false };

    const reply = await runAgent({
      model: deps.model,
      tenant,
      history,
      now: deps.now(),
      tools: { ...deps, conversation },
    });

    const id = await deps.conversations.addMessage(conversation, {
      author: 'bot',
      body: reply.text,
      category: options.category,
      ...reply.usage,
    });
    if (options.deliver && id) {
      try {
        await options.deliver(reply.text);
      } catch (error) {
        await deps.conversations.markUndelivered(conversation, id);
        throw error;
      }
    }
    return { reply: reply.text, handedOff: conversation.status !== 'bot' };
  }

  async function handleIncomingMessage(
    tenantId: string,
    message: IncomingMessage,
    options?: ReplyOptions,
  ): Promise<HandledMessage> {
    await recordIncomingMessage(tenantId, message);
    return replyToContact(tenantId, message.phone, options);
  }

  async function replyAsHuman(
    tenantId: string,
    conversationId: string,
    text: string,
    deliver: (contact: Omit<ConversationContact, 'conversation'>) => Promise<boolean>,
  ) {
    const found = await deps.conversations.find(tenantId, conversationId);
    if (!found) throw new NotFoundError(`Conversation ${conversationId} not found.`);
    const { conversation, ...contact } = found;

    const sent = await deliver(contact);
    if (conversation.status === 'bot') await deps.conversations.takeOver(conversation);
    await deps.conversations.addMessage(conversation, {
      author: 'human',
      body: text,
      category: sent ? 'service' : undefined,
    });
  }

  return { recordIncomingMessage, replyToContact, handleIncomingMessage, replyAsHuman };
}

export type Receptionist = ReturnType<typeof createReceptionist>;
