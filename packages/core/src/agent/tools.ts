import {
  type BusinessInfo,
  type Conversation,
  InvalidInputError,
  NotFoundError,
  SlotUnavailableError,
} from '../domain.ts';
import type {
  Appointments,
  Business,
  Conversations,
  ModelBlock,
  ToolDefinition,
  ToolResult,
} from '../ports.ts';

const MAX_RANGE_DAYS = 14;
const MAX_SLOTS = 40;
const DAY_MS = 86_400_000;

export interface ToolContext {
  conversation: Conversation;
  business: Business;
  appointments: Appointments;
  conversations: Conversations;
}

type ToolCall = Extract<ModelBlock, { type: 'tool_call' }>;
type Input = Record<string, unknown>;

function schema(properties: Record<string, { type: string; description: string }>) {
  return {
    type: 'object',
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  };
}

const LOCAL_DATE = 'Local date, YYYY-MM-DD.';
const LOCAL_START = 'Local start time from check_availability, YYYY-MM-DDTHH:MM.';

export const toolDefinitions = [
  {
    name: 'search_business_info',
    description:
      'Search the business information: policies, address, payments and other facts, plus the services with their ids, durations and prices, and the weekly opening hours.',
    inputSchema: schema({
      query: { type: 'string', description: 'What the customer wants to know, in Spanish.' },
    }),
  },
  {
    name: 'check_availability',
    description: `List free start times for a service between two dates (at most ${MAX_RANGE_DAYS} days).`,
    inputSchema: schema({
      service_id: { type: 'string', description: 'Service id from search_business_info.' },
      date_from: { type: 'string', description: LOCAL_DATE },
      date_to: { type: 'string', description: LOCAL_DATE },
    }),
  },
  {
    name: 'book_appointment',
    description: 'Book an appointment for the customer. Only after they confirmed the details.',
    inputSchema: schema({
      service_id: { type: 'string', description: 'Service id from search_business_info.' },
      start: { type: 'string', description: LOCAL_START },
      contact_name: { type: 'string', description: "Customer's full name." },
    }),
  },
  {
    name: 'list_my_appointments',
    description: "List the customer's upcoming appointments with their ids.",
    inputSchema: schema({}),
  },
  {
    name: 'reschedule_appointment',
    description: "Move one of the customer's appointments. Only after they confirmed the new time.",
    inputSchema: schema({
      appointment_id: { type: 'string', description: 'Id from list_my_appointments.' },
      new_start: { type: 'string', description: LOCAL_START },
    }),
  },
  {
    name: 'cancel_appointment',
    description: "Cancel one of the customer's appointments. Only after they confirmed.",
    inputSchema: schema({
      appointment_id: { type: 'string', description: 'Id from list_my_appointments.' },
    }),
  },
  {
    name: 'handoff_to_human',
    description:
      'Pass the conversation to the team. The bot stops replying until a person hands it back.',
    inputSchema: schema({
      reason: {
        type: 'string',
        description: 'Short reason in Spanish, shown to the team in the panel.',
      },
    }),
  },
] as const satisfies readonly ToolDefinition[];

type ToolName = (typeof toolDefinitions)[number]['name'];

const handlers: Record<ToolName, (input: Input, ctx: ToolContext) => Promise<unknown>> = {
  search_business_info: async (input, { business, conversation }) =>
    describeBusiness(await business.search(conversation.tenantId, text(input, 'query'))),

  check_availability: async (input, { appointments, conversation }) => {
    const from = date(input, 'date_from');
    const to = date(input, 'date_to');
    const days = (Date.parse(to) - Date.parse(from)) / DAY_MS;
    if (days < 0 || days >= MAX_RANGE_DAYS) {
      throw new InvalidInputError(`date_to must be within ${MAX_RANGE_DAYS} days after date_from.`);
    }
    const slots = await appointments.availableSlots(
      conversation.tenantId,
      text(input, 'service_id'),
      from,
      to,
    );
    return {
      slots: slots.slice(0, MAX_SLOTS),
      more: slots.length > MAX_SLOTS ? 'Narrow the dates to see later slots.' : undefined,
    };
  },

  book_appointment: async (input, { appointments, conversations, conversation }) => {
    const id = await appointments.book(
      conversation,
      text(input, 'service_id'),
      dateTime(input, 'start'),
    );
    await conversations.setContactName(conversation, text(input, 'contact_name'));
    return { booked: id };
  },

  list_my_appointments: async (_input, { appointments, conversation }) => ({
    appointments: await appointments.listUpcoming(conversation),
  }),

  reschedule_appointment: async (input, { appointments, conversation }) => {
    await appointments.reschedule(
      conversation,
      text(input, 'appointment_id'),
      dateTime(input, 'new_start'),
    );
    return { rescheduled: true };
  },

  cancel_appointment: async (input, { appointments, conversation }) => {
    await appointments.cancel(conversation, text(input, 'appointment_id'));
    return { cancelled: true };
  },

  handoff_to_human: async (input, ctx) => {
    await handOff(ctx, text(input, 'reason'));
    return { handedOff: true };
  },
};

export async function handOff({ conversations, conversation }: ToolContext, reason: string) {
  await conversations.handOff(conversation, reason);
  conversation.status = 'human';
}

export async function runTool(call: ToolCall, ctx: ToolContext): Promise<ToolResult> {
  const handler = handlers[call.name as ToolName];
  try {
    if (!handler) throw new InvalidInputError(`Unknown tool ${call.name}.`);
    const result = await handler(call.input, ctx);
    return { callId: call.id, content: JSON.stringify(result), isError: false };
  } catch (error) {
    if (error instanceof SlotUnavailableError) {
      return failure(call, 'That time is no longer free. Check availability again.');
    }
    if (error instanceof NotFoundError || error instanceof InvalidInputError) {
      return failure(call, error.message);
    }
    throw error;
  }
}

function failure(call: ToolCall, content: string): ToolResult {
  return { callId: call.id, content, isError: true };
}

function describeBusiness({ matches, services, openingHours }: BusinessInfo) {
  return {
    matches,
    services: services.map(({ priceCents, ...service }) => ({
      ...service,
      price: `$${(priceCents / 100).toFixed(2)}`,
    })),
    openingHours,
  };
}

function text(input: Input, key: string): string {
  const value = input[key];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new InvalidInputError(`${key} is required.`);
  }
  return value.trim();
}

function date(input: Input, key: string): string {
  return matching(input, key, /^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD');
}

function dateTime(input: Input, key: string): string {
  return matching(input, key, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'YYYY-MM-DDTHH:MM');
}

function matching(input: Input, key: string, pattern: RegExp, format: string): string {
  const value = text(input, key);
  if (!pattern.test(value) || Number.isNaN(Date.parse(value))) {
    throw new InvalidInputError(`${key} must be ${format}.`);
  }
  return value;
}
