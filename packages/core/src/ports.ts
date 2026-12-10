import type {
  Appointment,
  BusinessInfo,
  Conversation,
  MessageCategory,
  StoredMessage,
  Tenant,
  TokenUsage,
} from './domain.ts';

export interface NewMessage extends StoredMessage, Partial<TokenUsage> {
  externalId?: string;
  category?: MessageCategory;
}

export interface Business {
  tenant(tenantId: string): Promise<Tenant | null>;
  search(tenantId: string, query: string): Promise<BusinessInfo>;
}

export interface AppointmentOwner {
  tenantId: string;
  contactId: string;
}

export interface Appointments {
  availableSlots(tenantId: string, serviceId: string, from: string, to: string): Promise<string[]>;
  book(owner: AppointmentOwner, serviceId: string, start: string): Promise<string>;
  listUpcoming(owner: AppointmentOwner): Promise<Appointment[]>;
  reschedule(owner: AppointmentOwner, appointmentId: string, start: string): Promise<void>;
  cancel(owner: AppointmentOwner, appointmentId: string): Promise<void>;
}

export interface ConversationContact {
  conversation: Conversation;
  phone: string;
  windowOpen: boolean;
}

export interface Conversations {
  open(tenantId: string, phone: string): Promise<Conversation>;
  find(tenantId: string, conversationId: string): Promise<ConversationContact | null>;
  takeOver(conversation: Conversation): Promise<void>;
  recentMessages(conversation: Conversation, limit: number): Promise<StoredMessage[]>;
  /** Returns the new message's id, or null when its external id was already stored. */
  addMessage(conversation: Conversation, message: NewMessage): Promise<string | null>;
  markUndelivered(conversation: Conversation, messageId: string): Promise<void>;
  setContactName(conversation: Conversation, name: string): Promise<void>;
  handOff(conversation: Conversation, reason: string): Promise<void>;
}

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export type ModelBlock =
  | { type: 'text'; text: string }
  | { type: 'tool_call'; id: string; name: string; input: Record<string, unknown> };

export interface ModelTurn {
  blocks: ModelBlock[];
  stopReason: 'end_turn' | 'tool_use' | 'max_tokens' | 'refusal' | 'other';
  usage: TokenUsage;
  raw: unknown;
}

export interface ToolResult {
  callId: string;
  content: string;
  isError: boolean;
}

export type ModelMessage =
  | { role: 'user' | 'assistant'; text: string }
  | { role: 'model_turn'; turn: ModelTurn }
  | { role: 'tool_results'; results: ToolResult[] };

export interface ModelRequest {
  model: string;
  system: string;
  context: string;
  tools: readonly ToolDefinition[];
  messages: ModelMessage[];
}

export interface LanguageModel {
  respond(request: ModelRequest): Promise<ModelTurn>;
}
