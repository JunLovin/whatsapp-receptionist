export type ConversationStatus = 'bot' | 'human' | 'closed';

export type MessageAuthor = 'contact' | 'bot' | 'human';

export type MessageCategory = 'service' | 'utility' | 'marketing' | 'authentication';

export interface Tenant {
  id: string;
  name: string;
  timeZone: string;
  model: string;
  personality: string;
  welcomeMessage: string;
}

export interface Conversation {
  id: string;
  tenantId: string;
  contactId: string;
  status: ConversationStatus;
}

export interface StoredMessage {
  author: MessageAuthor;
  body: string;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  costUsd?: number;
}

export interface Service {
  id: string;
  name: string;
  durationMinutes: number;
  priceCents: number;
}

export interface OpeningHours {
  weekday: number;
  opens: string;
  closes: string;
}

export interface KnowledgeItem {
  title: string;
  content: string;
}

export interface BusinessInfo {
  matches: KnowledgeItem[];
  services: Service[];
  openingHours: OpeningHours[];
}

export interface Appointment {
  id: string;
  service: string;
  start: string;
}

export class SlotUnavailableError extends Error {
  override name = 'SlotUnavailableError';
}

export class NotFoundError extends Error {
  override name = 'NotFoundError';
}

export class InvalidInputError extends Error {
  override name = 'InvalidInputError';
}
