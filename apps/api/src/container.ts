import { createReceptionist, type LanguageModel } from '@receptionist/core';
import { anthropicLanguageModel } from './adapters/anthropic-language-model.ts';
import { geminiLanguageModel } from './adapters/gemini-language-model.ts';
import { postgresAppointments } from './adapters/postgres/appointments.ts';
import { postgresBusiness } from './adapters/postgres/business.ts';
import { postgresConversations } from './adapters/postgres/conversations.ts';
import { connect } from './adapters/postgres/database.ts';
import { postgresJobs } from './adapters/postgres/jobs.ts';
import { postgresUsage } from './adapters/postgres/usage.ts';

export interface ContainerOptions {
  databaseUrl: string;
  model?: LanguageModel;
  gemini?: { apiKey: string; model?: string } | null;
}

export function createContainer({ databaseUrl, model, gemini }: ContainerOptions) {
  const sql = connect(databaseUrl);
  const business = postgresBusiness(sql);
  const conversations = postgresConversations(sql);
  const receptionist = createReceptionist({
    model: model ?? (gemini ? geminiLanguageModel(gemini) : anthropicLanguageModel()),
    business,
    appointments: postgresAppointments(sql),
    conversations,
    now: () => new Date(),
  });
  return {
    receptionist,
    business,
    conversations,
    jobs: postgresJobs(sql),
    usage: postgresUsage(sql),
    sql,
    close: () => sql.end(),
  };
}
