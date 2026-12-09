import { createHandleIncomingMessage, type LanguageModel } from '@receptionist/core';
import { anthropicLanguageModel } from './adapters/anthropic-language-model.ts';
import { postgresAppointments } from './adapters/postgres/appointments.ts';
import { postgresBusiness } from './adapters/postgres/business.ts';
import { postgresConversations } from './adapters/postgres/conversations.ts';
import { connect } from './adapters/postgres/database.ts';
import { postgresUsage } from './adapters/postgres/usage.ts';

export interface ReceptionistOptions {
  databaseUrl: string;
  model?: LanguageModel;
}

export function createReceptionist({ databaseUrl, model }: ReceptionistOptions) {
  const sql = connect(databaseUrl);
  const handleIncomingMessage = createHandleIncomingMessage({
    model: model ?? anthropicLanguageModel(),
    business: postgresBusiness(sql),
    appointments: postgresAppointments(sql),
    conversations: postgresConversations(sql),
    now: () => new Date(),
  });
  return { handleIncomingMessage, usage: postgresUsage(sql), sql, close: () => sql.end() };
}
