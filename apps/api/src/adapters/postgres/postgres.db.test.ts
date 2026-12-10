import { randomUUID } from 'node:crypto';
import { META_MESSAGE_USD, NotFoundError, SlotUnavailableError } from '@receptionist/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { postgresAppointments } from './appointments.ts';
import { postgresBusiness } from './business.ts';
import { postgresConversations } from './conversations.ts';
import { connect } from './database.ts';
import { postgresJobs } from './jobs.ts';
import { postgresUsage } from './usage.ts';

const sql = connect(
  process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
);
const business = postgresBusiness(sql);
const appointments = postgresAppointments(sql);
const conversations = postgresConversations(sql);
const usage = postgresUsage(sql);
const jobs = postgresJobs(sql);

const tenantId = randomUUID();
const serviceId = randomUUID();
const MONDAY = '2030-01-07';

beforeAll(async () => {
  await sql`insert into public.tenants (id, name) values (${tenantId}, 'Adapter test clinic')`;
  await sql`
    insert into public.services (id, tenant_id, name, duration_minutes, price_cents)
    values (${serviceId}, ${tenantId}, 'Limpieza dental', 60, 3500)
  `;
  await sql`
    insert into public.availability_rules (tenant_id, weekday, start_time, end_time)
    values (${tenantId}, 1, '09:00', '11:00')
  `;
  await sql`
    insert into public.knowledge_items (tenant_id, title, content)
    values (${tenantId}, 'Formas de pago', 'Aceptamos tarjetas y transferencias.')
  `;
});

afterAll(async () => {
  await sql`delete from public.tenants where id = ${tenantId}`;
  await sql.end();
});

describe('postgres business', () => {
  it('loads an active tenant', async () => {
    expect(await business.tenant(tenantId)).toEqual({
      id: tenantId,
      name: 'Adapter test clinic',
      timeZone: 'America/Guayaquil',
      model: 'claude-haiku-5-5',
      personality: '',
      welcomeMessage: '',
    });
    expect(await business.tenant(randomUUID())).toBeNull();
  });

  it('finds knowledge, services and opening hours', async () => {
    expect(await business.search(tenantId, '¿Puedo pagar con tarjeta?')).toEqual({
      matches: [{ title: 'Formas de pago', content: 'Aceptamos tarjetas y transferencias.' }],
      services: [{ id: serviceId, name: 'Limpieza dental', durationMinutes: 60, priceCents: 3500 }],
      openingHours: [{ weekday: 1, opens: '09:00', closes: '11:00' }],
    });
  });
});

describe('postgres appointments and conversations', () => {
  it('books, lists, reschedules and cancels for the owning contact only', async () => {
    const owner = await conversations.open(tenantId, '593990000101');
    const stranger = await conversations.open(tenantId, '593990000102');

    expect(await appointments.availableSlots(tenantId, serviceId, MONDAY, MONDAY)).toEqual([
      `${MONDAY}T09:00`,
      `${MONDAY}T09:30`,
      `${MONDAY}T10:00`,
    ]);

    const id = await appointments.book(owner, serviceId, `${MONDAY}T09:30`);
    await expect(appointments.book(stranger, serviceId, `${MONDAY}T09:00`)).rejects.toThrow(
      SlotUnavailableError,
    );
    expect(await appointments.listUpcoming(owner)).toEqual([
      { id, service: 'Limpieza dental', start: `${MONDAY}T09:30` },
    ]);
    expect(await appointments.listUpcoming(stranger)).toEqual([]);

    await expect(appointments.reschedule(stranger, id, `${MONDAY}T10:00`)).rejects.toThrow(
      NotFoundError,
    );
    await expect(appointments.cancel(stranger, id)).rejects.toThrow(NotFoundError);
    await expect(appointments.cancel(owner, 'not-a-uuid')).rejects.toThrow(NotFoundError);

    await appointments.reschedule(owner, id, `${MONDAY}T10:00`);
    expect(await appointments.listUpcoming(owner)).toMatchObject([{ start: `${MONDAY}T10:00` }]);

    await appointments.cancel(owner, id);
    expect(await appointments.listUpcoming(owner)).toEqual([]);
  });

  it('keeps one open conversation per contact with its messages in order', async () => {
    const first = await conversations.open(tenantId, '593990000103');
    const again = await conversations.open(tenantId, '593990000103');
    expect(again).toEqual(first);
    expect(first).toMatchObject({ tenantId, status: 'bot' });

    for (const body of ['uno', 'dos', 'tres']) {
      await conversations.addMessage(first, { author: 'contact', body });
    }
    await conversations.addMessage(first, {
      author: 'bot',
      body: 'cuatro',
      category: 'service',
      inputTokens: 12,
      outputTokens: 3,
      costUsd: 0.0002,
    });
    const [stored] = await sql`
      select cost_usd::float as meta, ai_cost_usd::float as ai from public.messages
      where conversation_id = ${first.id} and author = 'bot'
    `;
    expect(stored).toEqual({ meta: META_MESSAGE_USD.service, ai: 0.0002 });

    expect(await conversations.recentMessages(first, 2)).toEqual([
      { author: 'contact', body: 'tres' },
      { author: 'bot', body: 'cuatro' },
    ]);

    await conversations.setContactName(first, 'Ana Pérez');
    await conversations.handOff(first, 'Customer asked for a person');

    expect(await conversations.open(tenantId, '593990000103')).toMatchObject({ status: 'human' });
    const [contact] = await sql`select name from public.contacts where id = ${first.contactId}`;
    expect(contact).toEqual({ name: 'Ana Pérez' });
    const handoffs = await sql`
      select reason from public.handoffs where conversation_id = ${first.id}
    `;
    expect([...handoffs]).toEqual([{ reason: 'Customer asked for a person' }]);
  });

  it("counts only today's customer messages for the demo cap", async () => {
    const before = await usage.contactMessagesToday(tenantId);
    const conversation = await conversations.open(tenantId, '593990000104');

    await conversations.addMessage(conversation, { author: 'contact', body: 'hola' });
    await conversations.addMessage(conversation, { author: 'contact', body: '¿siguen ahí?' });
    await conversations.addMessage(conversation, { author: 'bot', body: 'Sí' });
    await sql`
      insert into public.messages (tenant_id, conversation_id, author, body, created_at)
      values (${tenantId}, ${conversation.id}, 'contact', 'ayer', now() - interval '2 days')
    `;

    expect(await usage.contactMessagesToday(tenantId)).toBe(before + 2);
  });

  it('marks a reply that WhatsApp rejected as undelivered and free', async () => {
    const conversation = await conversations.open(tenantId, '593990000106');
    const id = await conversations.addMessage(conversation, {
      author: 'bot',
      body: 'Hola',
      category: 'service',
      inputTokens: 10,
      outputTokens: 5,
      costUsd: 0.002,
    });

    await conversations.markUndelivered(conversation, id ?? '');

    const [message] = await sql`
      select cost_usd, ai_cost_usd, delivery_failed_at is not null as failed
      from public.messages where id = ${id ?? ''}
    `;
    expect(message).toEqual({ costUsd: null, aiCostUsd: '0.002000', failed: true });
  });

  it('stores a WhatsApp message once and renews the 24-hour window', async () => {
    const conversation = await conversations.open(tenantId, '593990000105');
    const externalId = `wamid.${randomUUID()}`;

    expect(
      await conversations.addMessage(conversation, { author: 'contact', body: 'Hola', externalId }),
    ).toEqual(expect.any(String));
    expect(
      await conversations.addMessage(conversation, { author: 'contact', body: 'Hola', externalId }),
    ).toBeNull();
    await conversations.addMessage(conversation, {
      author: 'bot',
      body: '¡Hola!',
      category: 'service',
    });

    const messages = await sql`
      select author, category from public.messages where conversation_id = ${conversation.id}
      order by created_at
    `;
    expect([...messages]).toEqual([
      { author: 'contact', category: null },
      { author: 'bot', category: 'service' },
    ]);
    const [window] = await sql<{ hours: number }[]>`
      select extract(epoch from window_expires_at - now()) / 3600 as hours
      from public.conversations where id = ${conversation.id}
    `;
    expect(Number(window?.hours)).toBeCloseTo(24, 1);
  });
});

describe('postgres conversation lookup', () => {
  it('finds a conversation with its contact and window, and lets a person take it over', async () => {
    const conversation = await conversations.open(tenantId, '593990000106');

    expect(await conversations.find(tenantId, conversation.id)).toEqual({
      conversation,
      phone: '593990000106',
      windowOpen: false,
    });
    await conversations.addMessage(conversation, { author: 'contact', body: 'Hola' });
    await conversations.takeOver(conversation);

    expect(await conversations.find(tenantId, conversation.id)).toMatchObject({
      conversation: { status: 'human' },
      windowOpen: true,
    });
    expect(await conversations.find(randomUUID(), conversation.id)).toBeNull();
  });
});

describe('postgres tenant lookup', () => {
  it('finds a tenant by its WhatsApp phone number id', async () => {
    const phoneNumberId = randomUUID();
    await sql`
      update public.tenants set whatsapp_phone_number_id = ${phoneNumberId} where id = ${tenantId}
    `;

    expect(await business.tenantIdByPhoneNumberId(phoneNumberId)).toBe(tenantId);
    expect(await business.tenantIdByPhoneNumberId('unknown')).toBeNull();
  });
});

describe('postgres jobs', () => {
  it('claims each due reminder once, skipping demo visitors and late bookings', async () => {
    await sql`
      update public.tenants set whatsapp_phone_number_id = ${randomUUID()} where id = ${tenantId}
    `;
    const [customer, visitor] = await sql<{ id: string }[]>`
      insert into public.contacts (tenant_id, phone, name)
      values (${tenantId}, '593990000201', 'Luis Pérez'), (${tenantId}, 'demo:jobs', null)
      returning id
    `;
    const book = (contactId: string | undefined, hoursAhead: number, bookedHoursAgo: number) => sql`
      insert into public.appointments
        (tenant_id, contact_id, service_id, starts_at, ends_at, created_by, created_at)
      values (
        ${tenantId}, ${contactId ?? ''}, ${serviceId},
        now() + make_interval(hours => ${hoursAhead}),
        now() + make_interval(hours => ${hoursAhead + 1}),
        'bot', now() - make_interval(hours => ${bookedHoursAgo})
      )
      returning id
    `;
    const [due] = await book(customer?.id, 20, 48);
    await book(customer?.id, 22, 1);
    await book(visitor?.id, 18, 48);
    await book(customer?.id, 30, 48);

    const claimed = (await jobs.claimDueReminders()).filter((r) => r.tenantId === tenantId);
    const again = (await jobs.claimDueReminders()).filter((r) => r.tenantId === tenantId);

    expect(claimed).toEqual([
      expect.objectContaining({
        appointmentId: due?.id,
        phone: '593990000201',
        contactName: 'Luis Pérez',
        service: 'Limpieza dental',
        timeZone: 'America/Guayaquil',
      }),
    ]);
    expect(again).toEqual([]);
  });

  it('retries a released reminder up to three attempts in all', async () => {
    const claimOurs = async () =>
      (await jobs.claimDueReminders()).filter((r) => r.tenantId === tenantId);
    const [contact] = await sql<{ id: string }[]>`
      insert into public.contacts (tenant_id, phone) values (${tenantId}, '593990000202') returning id
    `;
    const [appointment] = await sql<{ id: string }[]>`
      insert into public.appointments
        (tenant_id, contact_id, service_id, starts_at, ends_at, created_by, created_at)
      values (
        ${tenantId}, ${contact?.id ?? ''}, ${serviceId},
        now() + interval '5 hours', now() + interval '6 hours', 'bot', now() - interval '2 days'
      )
      returning id
    `;
    const id = appointment?.id ?? '';

    for (let attempt = 1; attempt <= 3; attempt++) {
      expect((await claimOurs()).map((r) => r.appointmentId)).toEqual([id]);
      await jobs.releaseReminder(id);
    }
    expect(await claimOurs()).toEqual([]);

    await sql`update public.appointments set starts_at = starts_at + interval '1 hour', ends_at = ends_at + interval '1 hour' where id = ${id}`;
    expect((await claimOurs()).map((r) => r.appointmentId)).toEqual([id]);
  });

  it('cleans up only stale demo visitors', async () => {
    await sql`
      insert into public.contacts (tenant_id, phone, created_at)
      values (${tenantId}, 'demo:stale', now() - interval '2 days')
    `;

    expect(await jobs.cleanDemo(tenantId)).toBe(1);
    const left =
      await sql`select phone from public.contacts where tenant_id = ${tenantId} and phone like 'demo:%'`;
    expect(left.map((row) => row.phone)).not.toContain('demo:stale');
  });
});
