import {
  type Conversation,
  type Conversations,
  META_MESSAGE_USD,
  type StoredMessage,
} from '@receptionist/core';
import { type Sql, toDomainError } from './database.ts';

export function postgresConversations(sql: Sql): Conversations {
  return {
    async open(tenantId, phone) {
      const [contact] = await sql<{ id: string }[]>`
        insert into public.contacts (tenant_id, phone)
        values (${tenantId}, ${phone})
        on conflict (tenant_id, phone) do update set phone = excluded.phone
        returning id
      `.catch(toDomainError);
      if (!contact) throw new Error('The contact was not saved.');

      await sql`
        insert into public.conversations (tenant_id, contact_id)
        values (${tenantId}, ${contact.id})
        on conflict (contact_id) where status <> 'closed' do nothing
      `;
      const [conversation] = await sql<Conversation[]>`
        select id, tenant_id, contact_id, status
        from public.conversations
        where contact_id = ${contact.id} and status <> 'closed'
      `;
      if (!conversation) throw new Error('The conversation was not opened.');
      return conversation;
    },

    async find(tenantId, conversationId) {
      const [found] = await sql<(Conversation & { phone: string; windowOpen: boolean })[]>`
        select
          c.id, c.tenant_id, c.contact_id, c.status, k.phone,
          coalesce(c.window_expires_at > now(), false) as window_open
        from public.conversations c
        join public.contacts k on k.id = c.contact_id
        where c.tenant_id = ${tenantId} and c.id = ${conversationId}
      `.catch(toDomainError);
      if (!found) return null;
      const { phone, windowOpen, ...conversation } = found;
      return { conversation, phone, windowOpen };
    },

    async takeOver(conversation) {
      await sql`
        update public.conversations set status = 'human'
        where tenant_id = ${conversation.tenantId} and id = ${conversation.id}
      `;
    },

    async recentMessages(conversation, limit) {
      const messages = await sql<StoredMessage[]>`
        select author, body
        from (
          select author, body, created_at
          from public.messages
          where tenant_id = ${conversation.tenantId} and conversation_id = ${conversation.id}
          order by created_at desc
          limit ${limit}
        ) as recent
        order by created_at
      `;
      return [...messages];
    },

    async addMessage(conversation, message) {
      return sql.begin(async (tx) => {
        const [inserted] = await tx<{ id: string }[]>`
          insert into public.messages (
            tenant_id, conversation_id, author, body, wa_message_id, category, cost_usd,
            input_tokens, output_tokens, ai_cost_usd
          )
          values (
            ${conversation.tenantId}, ${conversation.id}, ${message.author}, ${message.body},
            ${message.externalId ?? null}, ${message.category ?? null},
            ${message.category ? META_MESSAGE_USD[message.category] : null},
            ${message.inputTokens ?? null}, ${message.outputTokens ?? null},
            ${message.costUsd ?? null}
          )
          on conflict (wa_message_id) do nothing
          returning id
        `;
        if (!inserted) return null;

        const fromContact = message.author === 'contact';
        await tx`
          update public.conversations
          set
            last_activity_at = now(),
            window_expires_at = case
              when ${fromContact} then now() + interval '24 hours'
              else window_expires_at
            end
          where id = ${conversation.id}
        `;
        return inserted.id;
      });
    },

    async markUndelivered(conversation, messageId) {
      await sql`
        update public.messages
        set delivery_failed_at = now(), cost_usd = null
        where id = ${messageId} and tenant_id = ${conversation.tenantId}
      `;
    },

    async setContactName(conversation, name) {
      await sql`
        update public.contacts
        set name = ${name}
        where tenant_id = ${conversation.tenantId} and id = ${conversation.contactId}
      `;
    },

    async handOff(conversation, reason) {
      await sql.begin(async (tx) => {
        await tx`
          update public.conversations set status = 'human'
          where tenant_id = ${conversation.tenantId} and id = ${conversation.id}
        `;
        await tx`
          insert into public.handoffs (tenant_id, conversation_id, reason)
          values (${conversation.tenantId}, ${conversation.id}, ${reason})
        `;
      });
    },
  };
}
