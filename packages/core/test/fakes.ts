import {
  type Appointment,
  type Conversation,
  NotFoundError,
  SlotUnavailableError,
  type Tenant,
} from '../src/domain.ts';
import type {
  AppointmentOwner,
  Appointments,
  Business,
  Conversations,
  LanguageModel,
  ModelBlock,
  ModelRequest,
  ModelTurn,
  NewMessage,
} from '../src/ports.ts';

export const TENANT: Tenant = {
  id: 'tenant-1',
  name: 'Clínica Dental Sonríe',
  timeZone: 'America/Guayaquil',
  model: 'test-model',
  personality: 'Tono cercano.',
  welcomeMessage: '¡Bienvenido a la clínica!',
};

export const CLEANING = 'service-cleaning';

export function fakeBusiness(): Business {
  return {
    tenant: async (tenantId) => (tenantId === TENANT.id ? TENANT : null),
    search: async () => ({
      matches: [{ title: 'Urgencias', content: 'Llama al 02 255 0000.' }],
      services: [{ id: CLEANING, name: 'Limpieza dental', durationMinutes: 45, priceCents: 3500 }],
      openingHours: [{ weekday: 1, opens: '09:00', closes: '13:00' }],
    }),
  };
}

interface StoredAppointment extends AppointmentOwner {
  id: string;
  serviceId: string;
  start: string;
  status: 'booked' | 'cancelled';
}

export function fakeAppointments(openSlots: string[]) {
  const stored: StoredAppointment[] = [];
  const isTaken = (start: string, ignoreId?: string) =>
    stored.some((a) => a.status === 'booked' && a.start === start && a.id !== ignoreId);
  const owned = (owner: AppointmentOwner, id: string) => {
    const appointment = stored.find(
      (a) =>
        a.id === id &&
        a.status === 'booked' &&
        a.tenantId === owner.tenantId &&
        a.contactId === owner.contactId,
    );
    if (!appointment) throw new NotFoundError(`Appointment ${id} not found.`);
    return appointment;
  };

  const port: Appointments = {
    availableSlots: async () => openSlots.filter((start) => !isTaken(start)),
    book: async (owner, serviceId, start) => {
      if (!openSlots.includes(start) || isTaken(start)) throw new SlotUnavailableError();
      const id = `appointment-${stored.length + 1}`;
      stored.push({ ...owner, id, serviceId, start, status: 'booked' });
      return id;
    },
    listUpcoming: async (owner) =>
      stored
        .filter((a) => a.status === 'booked' && a.contactId === owner.contactId)
        .map((a): Appointment => ({ id: a.id, service: 'Limpieza dental', start: a.start })),
    reschedule: async (owner, id, start) => {
      const appointment = owned(owner, id);
      if (!openSlots.includes(start) || isTaken(start, id)) throw new SlotUnavailableError();
      appointment.start = start;
    },
    cancel: async (owner, id) => {
      owned(owner, id).status = 'cancelled';
    },
  };
  return { port, stored };
}

export function fakeConversations() {
  const conversations = new Map<string, Conversation>();
  const messages = new Map<string, NewMessage[]>();
  const externalIds = new Set<string>();
  const closedWindows = new Set<string>();
  const names = new Map<string, string>();
  const handoffs: string[] = [];
  const undelivered: string[] = [];

  const port: Conversations = {
    open: async (tenantId, phone) => {
      const existing = conversations.get(phone);
      if (existing) return { ...existing };
      const created: Conversation = {
        id: `conversation-${phone}`,
        tenantId,
        contactId: `contact-${phone}`,
        status: 'bot',
      };
      conversations.set(phone, created);
      return { ...created };
    },
    find: async (tenantId, conversationId) => {
      for (const [phone, conversation] of conversations) {
        if (conversation.id === conversationId && conversation.tenantId === tenantId) {
          return {
            conversation: { ...conversation },
            phone,
            windowOpen: !closedWindows.has(phone),
          };
        }
      }
      return null;
    },
    takeOver: async (conversation) => {
      for (const stored of conversations.values()) {
        if (stored.id === conversation.id) stored.status = 'human';
      }
    },
    recentMessages: async (conversation, limit) =>
      (messages.get(conversation.id) ?? []).slice(-limit),
    addMessage: async (conversation, message) => {
      if (message.externalId) {
        if (externalIds.has(message.externalId)) return null;
        externalIds.add(message.externalId);
      }
      const stored = messages.get(conversation.id) ?? [];
      messages.set(conversation.id, [...stored, message]);
      return `message-${stored.length}`;
    },
    markUndelivered: async (_conversation, messageId) => {
      undelivered.push(messageId);
    },
    setContactName: async (conversation, name) => {
      names.set(conversation.contactId, name);
    },
    handOff: async (conversation, reason) => {
      for (const stored of conversations.values()) {
        if (stored.id === conversation.id) stored.status = 'human';
      }
      handoffs.push(reason);
    },
  };
  return { port, messages, names, handoffs, closedWindows, undelivered };
}

export const say = (text: string): ModelTurn => turn([{ type: 'text', text }], 'end_turn');

export const use = (name: string, input: Record<string, unknown> = {}): ModelTurn =>
  turn([{ type: 'tool_call', id: `call-${name}`, name, input }], 'tool_use');

export function turn(blocks: ModelBlock[], stopReason: ModelTurn['stopReason']): ModelTurn {
  return {
    blocks,
    stopReason,
    usage: { inputTokens: 10, outputTokens: 5, costUsd: 0.001 },
    raw: blocks,
  };
}

export function scriptedModel(script: ModelTurn[]) {
  const requests: ModelRequest[] = [];
  const model: LanguageModel = {
    respond: async (request) => {
      requests.push({ ...request, messages: [...request.messages] });
      const next = script.shift();
      if (!next) throw new Error('The scripted model ran out of turns.');
      return next;
    },
  };
  return { model, requests };
}
