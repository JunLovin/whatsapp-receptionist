import type { LanguageModel, ModelMessage, ModelTurn } from '@receptionist/core';

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const MAX_OUTPUT_TOKENS = 4096;
const RETRYABLE_STATUSES = new Set([429, 500, 503]);
const MAX_RETRIES = 2;

export const DEFAULT_GEMINI_MODEL = 'gemini-flash-latest';

interface FunctionCall {
  id?: string;
  name: string;
  args?: Record<string, unknown>;
}

interface Part {
  text?: string;
  thought?: boolean;
  functionCall?: FunctionCall;
  functionResponse?: { id?: string; name: string; response: Record<string, unknown> };
  [key: string]: unknown;
}

interface Content {
  role: 'user' | 'model';
  parts: Part[];
}

interface GenerateContentResponse {
  candidates?: { content?: { parts?: Part[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
  };
}

interface GeminiCall {
  id: string;
  name: string;
  native: boolean;
}

interface GeminiRaw {
  parts: Part[];
  calls: GeminiCall[];
}

export interface GeminiOptions {
  apiKey: string;
  model?: string;
  fetch?: typeof fetch;
  retryDelayMs?: number;
}

export class GeminiApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(`Gemini API ${status}: ${message}`);
    this.status = status;
  }
}

export function geminiLanguageModel({
  apiKey,
  model = DEFAULT_GEMINI_MODEL,
  fetch: send = fetch,
  retryDelayMs = 1000,
}: GeminiOptions): LanguageModel {
  return {
    async respond({ system, context, tools, messages }) {
      const request = {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }, { text: context }] },
          contents: toContents(messages),
          tools: tools.length
            ? [
                {
                  functionDeclarations: tools.map((tool) => ({
                    name: tool.name,
                    description: tool.description,
                    parametersJsonSchema: tool.inputSchema,
                  })),
                },
              ]
            : undefined,
          generationConfig: { maxOutputTokens: MAX_OUTPUT_TOKENS },
        }),
      };

      for (let attempt = 0; ; attempt++) {
        const response = await send(`${API_BASE}/models/${model}:generateContent`, request);
        const data = (await response.json().catch(() => ({}))) as GenerateContentResponse & {
          error?: { message?: string };
        };
        if (response.ok) return toTurn(data);
        if (!RETRYABLE_STATUSES.has(response.status) || attempt === MAX_RETRIES) {
          throw new GeminiApiError(response.status, data.error?.message ?? response.statusText);
        }
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs * 2 ** attempt));
      }
    },
  };
}

export function toTurn(data: GenerateContentResponse): ModelTurn {
  const candidate = data.candidates?.[0];
  const parts = candidate?.content?.parts ?? [];
  const blocks: ModelTurn['blocks'] = [];
  const calls: GeminiCall[] = [];

  for (const part of parts) {
    if (part.functionCall) {
      const { id, name, args } = part.functionCall;
      const callId = id ?? `${name}:${calls.length + 1}`;
      calls.push({ id: callId, name, native: id !== undefined });
      blocks.push({ type: 'tool_call', id: callId, name, input: args ?? {} });
    } else if (part.text && !part.thought) {
      blocks.push({ type: 'text', text: part.text });
    }
  }

  const usage = data.usageMetadata ?? {};
  return {
    blocks,
    stopReason: stopReason(
      candidate?.finishReason,
      calls.length > 0,
      data.promptFeedback?.blockReason,
    ),
    usage: {
      inputTokens: usage.promptTokenCount ?? 0,
      outputTokens: (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0),
      costUsd: 0,
    },
    // The parts go back unchanged on the next turn, which keeps Gemini's thought signatures.
    raw: { parts, calls } satisfies GeminiRaw,
  };
}

function toContents(messages: ModelMessage[]): Content[] {
  const toolCalls = new Map<string, GeminiCall>();
  const contents: Content[] = [];

  for (const message of messages) {
    switch (message.role) {
      case 'user':
        contents.push({ role: 'user', parts: [{ text: message.text }] });
        break;
      case 'assistant':
        contents.push({ role: 'model', parts: [{ text: message.text }] });
        break;
      case 'model_turn': {
        const raw = message.turn.raw as GeminiRaw;
        for (const call of raw.calls) toolCalls.set(call.id, call);
        contents.push({ role: 'model', parts: raw.parts });
        break;
      }
      case 'tool_results':
        contents.push({
          role: 'user',
          parts: message.results.map((result) => {
            const call = toolCalls.get(result.callId);
            return {
              functionResponse: {
                ...(call?.native ? { id: result.callId } : {}),
                name: call?.name ?? result.callId.split(':')[0] ?? result.callId,
                response: result.isError
                  ? { error: result.content }
                  : { result: parseJson(result.content) },
              },
            };
          }),
        });
        break;
    }
  }
  return contents;
}

function parseJson(content: string): unknown {
  try {
    return JSON.parse(content);
  } catch {
    return content;
  }
}

function stopReason(
  reason: string | undefined,
  hasCalls: boolean,
  blockReason: string | undefined,
): ModelTurn['stopReason'] {
  if (blockReason) return 'refusal';
  if (hasCalls) return 'tool_use';
  switch (reason) {
    case 'STOP':
      return 'end_turn';
    case 'MAX_TOKENS':
      return 'max_tokens';
    case 'SAFETY':
    case 'PROHIBITED_CONTENT':
    case 'BLOCKLIST':
    case 'SPII':
      return 'refusal';
    default:
      return 'other';
  }
}
