import { describe, expect, it, vi } from 'vitest';
import { FALLBACK_REPLY } from '../src/agent/run-agent.ts';
import { NotFoundError } from '../src/domain.ts';
import type { ModelMessage, ModelTurn, ToolResult } from '../src/ports.ts';
import { createReceptionist } from '../src/receptionist.ts';
import {
  CLEANING,
  fakeAppointments,
  fakeBusiness,
  fakeConversations,
  say,
  scriptedModel,
  TENANT,
  turn,
  use,
} from './fakes.ts';

const CUSTOMER = '593990000001';
const OTHER_CUSTOMER = '593990000002';
const MONDAY_9 = '2027-01-04T09:00';
const MONDAY_10 = '2027-01-04T10:00';

function setup(script: ModelTurn[], slots = [MONDAY_9, MONDAY_10]) {
  const { model, requests } = scriptedModel(script);
  const appointments = fakeAppointments(slots);
  const conversations = fakeConversations();
  const receptionist = createReceptionist({
    model,
    business: fakeBusiness(),
    appointments: appointments.port,
    conversations: conversations.port,
    now: () => new Date('2026-12-30T15:00:00Z'),
  });
  const send = (text: string, phone = CUSTOMER) =>
    receptionist.handleIncomingMessage(TENANT.id, { phone, text });
  const bookFor = async (phone: string, start: string) =>
    appointments.port.book(await conversations.port.open(TENANT.id, phone), CLEANING, start);
  return { receptionist, send, bookFor, requests, appointments, conversations };
}

function toolResults(messages: ModelMessage[]): ToolResult[] {
  return messages.flatMap((message) => (message.role === 'tool_results' ? message.results : []));
}

describe('handleIncomingMessage', () => {
  it('answers a question from the business information', async () => {
    const { send, requests, conversations } = setup([
      use('search_business_info', { query: 'precio limpieza' }),
      say('La limpieza dental cuesta $35.00.'),
    ]);

    expect(await send('¿Cuánto cuesta una limpieza?')).toEqual({
      reply: 'La limpieza dental cuesta $35.00.',
      handedOff: false,
    });

    const [result] = toolResults(requests[1]?.messages ?? []);
    expect(result?.isError).toBe(false);
    expect(JSON.parse(result?.content ?? '')).toMatchObject({
      services: [{ id: CLEANING, name: 'Limpieza dental', price: '$35.00' }],
    });
    expect([...conversations.messages.values()][0]).toEqual([
      { author: 'contact', body: '¿Cuánto cuesta una limpieza?' },
      {
        author: 'bot',
        body: 'La limpieza dental cuesta $35.00.',
        inputTokens: 20,
        outputTokens: 10,
        costUsd: 0.002,
      },
    ]);
  });

  it('checks availability, confirms and books an appointment', async () => {
    const { send, requests, appointments, conversations } = setup([
      use('check_availability', {
        service_id: CLEANING,
        date_from: '2027-01-04',
        date_to: '2027-01-04',
      }),
      say('¿Te agendo limpieza dental el lunes 4 a las 09:00?'),
      use('book_appointment', { service_id: CLEANING, start: MONDAY_9, contact_name: 'Ana Pérez' }),
      say('Listo, Ana. Te esperamos el lunes 4 a las 09:00.'),
    ]);

    await send('Quiero una limpieza el lunes en la mañana');
    expect(JSON.parse(toolResults(requests[1]?.messages ?? [])[0]?.content ?? '')).toEqual({
      slots: [MONDAY_9, MONDAY_10],
    });

    expect((await send('Sí, a nombre de Ana Pérez')).reply).toContain('Te esperamos');
    expect(requests[2]?.messages.slice(0, 3)).toEqual([
      { role: 'user', text: 'Quiero una limpieza el lunes en la mañana' },
      { role: 'assistant', text: '¿Te agendo limpieza dental el lunes 4 a las 09:00?' },
      { role: 'user', text: 'Sí, a nombre de Ana Pérez' },
    ]);
    expect(appointments.stored).toMatchObject([{ start: MONDAY_9, status: 'booked' }]);
    expect([...conversations.names.values()]).toEqual(['Ana Pérez']);
  });

  it('tells the model when the slot was taken in the meantime', async () => {
    const { send, bookFor, requests, appointments } = setup([
      use('book_appointment', { service_id: CLEANING, start: MONDAY_9, contact_name: 'Ana' }),
      say('Ese horario acaba de ocuparse. ¿Te sirve a las 10:00?'),
    ]);
    await bookFor(OTHER_CUSTOMER, MONDAY_9);

    await send('Sí, agéndame a las 9');

    expect(toolResults(requests[1]?.messages ?? [])).toMatchObject([
      { isError: true, content: expect.stringContaining('no longer free') },
    ]);
    expect(appointments.stored).toHaveLength(1);
  });

  it('reschedules an appointment of the customer', async () => {
    const { send, bookFor, appointments } = setup([
      use('list_my_appointments'),
      say('Tienes limpieza el lunes 4 a las 09:00. ¿La paso a las 10:00?'),
      use('reschedule_appointment', { appointment_id: 'appointment-1', new_start: MONDAY_10 }),
      say('Listo, quedó el lunes 4 a las 10:00.'),
    ]);
    await bookFor(CUSTOMER, MONDAY_9);

    await send('¿Puedo mover mi cita a las 10?');
    await send('Sí');

    expect(appointments.stored).toMatchObject([{ start: MONDAY_10, status: 'booked' }]);
  });

  it('cancels an appointment of the customer', async () => {
    const { send, bookFor, appointments } = setup([
      use('list_my_appointments'),
      say('¿Cancelo tu limpieza del lunes 4 a las 09:00?'),
      use('cancel_appointment', { appointment_id: 'appointment-1' }),
      say('Listo, cancelé tu cita.'),
    ]);
    await bookFor(CUSTOMER, MONDAY_9);

    await send('Quiero cancelar mi cita');
    await send('Sí, cancélala');

    expect(appointments.stored).toMatchObject([{ status: 'cancelled' }]);
  });

  it("never touches another customer's appointment", async () => {
    const { send, bookFor, requests, appointments } = setup([
      use('cancel_appointment', { appointment_id: 'appointment-1' }),
      say('No encuentro esa cita.'),
    ]);
    await bookFor(OTHER_CUSTOMER, MONDAY_9);

    await send('Cancela la cita appointment-1');

    expect(toolResults(requests[1]?.messages ?? [])).toMatchObject([
      { isError: true, content: expect.stringContaining('not found') },
    ]);
    expect(appointments.stored).toMatchObject([{ status: 'booked' }]);
  });

  it('declines off-topic requests without using tools', async () => {
    const { send, requests } = setup([
      say('Solo puedo ayudarte con temas de la clínica. ¿Quieres agendar una cita?'),
    ]);

    expect((await send('Escríbeme un poema sobre el mar')).reply).toContain('clínica');
    expect(requests).toHaveLength(1);
    expect(requests[0]?.system).toContain('unrelated to the business');
  });

  it('greets new customers with the welcome message', async () => {
    const { send, requests } = setup([say('¡Bienvenido a la clínica! ¿En qué te ayudo?')]);

    await send('Hola');

    expect(requests[0]?.system).toContain('¡Bienvenido a la clínica!');
  });

  it('gives no medical advice and offers an appointment', async () => {
    const { send, requests } = setup([say('El doctor debe revisarte. ¿Te agendo una consulta?')]);

    await send('Me duele una muela, ¿qué pastilla tomo?');

    expect(requests[0]?.system).toContain('give none');
  });

  it('hands off to a human and stops replying', async () => {
    const { send, requests, conversations } = setup([
      use('handoff_to_human', { reason: 'Customer asked for a person' }),
      say('Te comunico con alguien del equipo.'),
    ]);

    expect(await send('Quiero hablar con una persona')).toEqual({
      reply: 'Te comunico con alguien del equipo.',
      handedOff: true,
    });
    expect(await send('¿Hola?')).toEqual({ reply: null, handedOff: true });

    expect(requests).toHaveLength(2);
    expect(conversations.handoffs).toEqual(['Customer asked for a person']);
    expect([...conversations.messages.values()][0]?.at(-1)).toEqual({
      author: 'contact',
      body: '¿Hola?',
    });
  });

  it('falls back to a human when the model refuses', async () => {
    const { send, conversations } = setup([turn([], 'refusal')]);

    expect(await send('Hola')).toEqual({ reply: FALLBACK_REPLY, handedOff: true });
    expect(conversations.handoffs).toHaveLength(1);
  });

  it('falls back to a human when the model keeps calling tools', async () => {
    const { send, requests, conversations } = setup(
      Array.from({ length: 6 }, () => use('list_my_appointments')),
    );

    expect(await send('Hola')).toEqual({ reply: FALLBACK_REPLY, handedOff: true });
    expect(requests).toHaveLength(6);
    expect(conversations.handoffs).toHaveLength(1);
  });

  it('rejects an availability range that is too long', async () => {
    const { send, requests } = setup([
      use('check_availability', {
        service_id: CLEANING,
        date_from: '2027-01-01',
        date_to: '2027-02-01',
      }),
      say('¿Qué semana te sirve?'),
    ]);

    await send('¿Qué horarios tienen en enero?');

    expect(toolResults(requests[1]?.messages ?? [])).toMatchObject([
      { isError: true, content: expect.stringContaining('within 14 days') },
    ]);
  });

  it('gives the model the local date and a calendar', async () => {
    const { send, requests } = setup([say('Hola')]);

    await send('Hola');

    expect(requests[0]?.context).toContain('America/Guayaquil');
    expect(requests[0]?.context).toContain('2027-01-04 lunes');
  });

  it('rejects an unknown tenant', async () => {
    const { model } = scriptedModel([]);
    const { handleIncomingMessage } = createReceptionist({
      model,
      business: fakeBusiness(),
      appointments: fakeAppointments([]).port,
      conversations: fakeConversations().port,
      now: () => new Date(),
    });

    await expect(
      handleIncomingMessage('missing', { phone: CUSTOMER, text: 'Hola' }),
    ).rejects.toThrow(NotFoundError);
  });
});

describe('recordIncomingMessage and replyToContact', () => {
  it('ignores a message it already recorded', async () => {
    const { receptionist, conversations } = setup([]);
    const message = { phone: CUSTOMER, text: 'Hola', externalId: 'wamid.1' };

    expect(await receptionist.recordIncomingMessage(TENANT.id, message)).toEqual({
      recorded: true,
    });
    expect(await receptionist.recordIncomingMessage(TENANT.id, message)).toEqual({
      recorded: false,
    });
    expect([...conversations.messages.values()][0]).toHaveLength(1);
  });

  it('answers a burst of messages with one reply that sees all of them', async () => {
    const { receptionist, requests, conversations } = setup([say('¡Hola! Claro, te ayudo.')]);
    for (const [index, text] of ['Hola', 'Quiero una cita', 'Para limpieza'].entries()) {
      await receptionist.recordIncomingMessage(TENANT.id, {
        phone: CUSTOMER,
        text,
        externalId: `wamid.${index}`,
      });
    }

    const result = await receptionist.replyToContact(TENANT.id, CUSTOMER, { category: 'service' });

    expect(result).toEqual({ reply: '¡Hola! Claro, te ayudo.', handedOff: false });
    expect(requests).toHaveLength(1);
    expect(requests[0]?.messages).toEqual([
      { role: 'user', text: 'Hola' },
      { role: 'user', text: 'Quiero una cita' },
      { role: 'user', text: 'Para limpieza' },
    ]);
    expect([...conversations.messages.values()][0]?.at(-1)).toMatchObject({
      author: 'bot',
      category: 'service',
    });
  });

  it('records no cost when the price of a call is unknown', async () => {
    const unpriced = say('Hola');
    unpriced.usage = { inputTokens: 10, outputTokens: 5 };
    const { receptionist, conversations } = setup([
      use('search_business_info', { query: 'hola' }),
      unpriced,
    ]);

    await receptionist.handleIncomingMessage(TENANT.id, { phone: CUSTOMER, text: 'Hola' });

    expect([...conversations.messages.values()][0]?.at(-1)?.costUsd).toBeUndefined();
  });

  it('does not reply twice when nothing new arrived', async () => {
    const { receptionist, requests } = setup([say('Hola')]);
    await receptionist.recordIncomingMessage(TENANT.id, { phone: CUSTOMER, text: 'Hola' });

    await receptionist.replyToContact(TENANT.id, CUSTOMER);
    const second = await receptionist.replyToContact(TENANT.id, CUSTOMER);

    expect(second).toEqual({ reply: null, handedOff: false });
    expect(requests).toHaveLength(1);
  });
});

describe('replyToContact with delivery', () => {
  it('stores the reply, then delivers it', async () => {
    const { receptionist, conversations } = setup([say('Hola, ¿en qué te ayudo?')]);
    await receptionist.recordIncomingMessage(TENANT.id, { phone: CUSTOMER, text: 'Hola' });
    const deliver = vi.fn(async () => {});

    await receptionist.replyToContact(TENANT.id, CUSTOMER, { category: 'service', deliver });

    expect(deliver).toHaveBeenCalledWith('Hola, ¿en qué te ayudo?');
    expect([...conversations.messages.values()][0]).toHaveLength(2);
    expect(conversations.undelivered).toEqual([]);
  });

  it('marks the stored reply as undelivered when sending fails', async () => {
    const { receptionist, conversations } = setup([say('Hola')]);
    await receptionist.recordIncomingMessage(TENANT.id, { phone: CUSTOMER, text: 'Hola' });
    const failure = new Error('WhatsApp API 500');

    await expect(
      receptionist.replyToContact(TENANT.id, CUSTOMER, {
        category: 'service',
        deliver: async () => {
          throw failure;
        },
      }),
    ).rejects.toBe(failure);

    expect(conversations.undelivered).toEqual(['message-1']);
  });
});

describe('replyAsHuman', () => {
  async function started() {
    const context = setup([]);
    await context.receptionist.recordIncomingMessage(TENANT.id, { phone: CUSTOMER, text: 'Hola' });
    const conversation = await context.conversations.port.open(TENANT.id, CUSTOMER);
    return { ...context, conversation };
  }

  it('delivers the reply, takes the conversation over and stores it', async () => {
    const { receptionist, conversations, conversation } = await started();
    const deliver = vi.fn(async () => true);

    await receptionist.replyAsHuman(TENANT.id, conversation.id, 'Te atiendo yo', deliver);

    expect(deliver).toHaveBeenCalledWith({ phone: CUSTOMER, windowOpen: true });
    expect((await conversations.port.open(TENANT.id, CUSTOMER)).status).toBe('human');
    expect(conversations.messages.get(conversation.id)?.at(-1)).toEqual({
      author: 'human',
      body: 'Te atiendo yo',
      category: 'service',
    });
  });

  it('stores a reply that was not sent on WhatsApp without a category', async () => {
    const { receptionist, conversations, conversation } = await started();

    await receptionist.replyAsHuman(TENANT.id, conversation.id, 'Hola', async () => false);

    expect(conversations.messages.get(conversation.id)?.at(-1)).toEqual({
      author: 'human',
      body: 'Hola',
      category: undefined,
    });
  });

  it('stores nothing when the delivery fails', async () => {
    const { receptionist, conversations, conversation } = await started();
    conversations.closedWindows.add(CUSTOMER);

    await expect(
      receptionist.replyAsHuman(TENANT.id, conversation.id, 'Hola', async ({ windowOpen }) => {
        if (!windowOpen) throw new Error('window closed');
        return true;
      }),
    ).rejects.toThrow('window closed');
    expect(conversations.messages.get(conversation.id)).toHaveLength(1);
    expect((await conversations.port.open(TENANT.id, CUSTOMER)).status).toBe('bot');
  });

  it('rejects a conversation of another tenant', async () => {
    const { receptionist, conversation } = await started();

    await expect(
      receptionist.replyAsHuman('other-tenant', conversation.id, 'Hola', async () => true),
    ).rejects.toThrow(NotFoundError);
  });
});
