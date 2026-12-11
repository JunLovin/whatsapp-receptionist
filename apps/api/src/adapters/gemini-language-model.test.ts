import type { ModelRequest } from '@receptionist/core';
import { describe, expect, it } from 'vitest';
import { GeminiApiError, geminiLanguageModel, toTurn } from './gemini-language-model.ts';

const request = (messages: ModelRequest['messages']): ModelRequest => ({
  model: 'claude-haiku-5-5',
  system: 'Eres la recepcionista.',
  context: 'Hoy es lunes.',
  tools: [
    {
      name: 'check_availability',
      description: 'List free times.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    },
  ],
  messages,
});

function fakeFetch(body: unknown, status = 200) {
  const calls: { url: string; body: Record<string, unknown>; headers: Record<string, string> }[] =
    [];
  const send = (async (url: string, init: RequestInit) => {
    calls.push({
      url,
      body: JSON.parse(init.body as string),
      headers: init.headers as Record<string, string>,
    });
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { send, calls };
}

describe('toTurn', () => {
  it('turns function calls into tool calls and keeps the parts for the next turn', () => {
    const parts = [
      { text: 'pensando', thought: true },
      {
        functionCall: { name: 'check_availability', args: { service_id: 's1' } },
        thoughtSignature: 'sig',
      },
    ];
    const turn = toTurn({
      candidates: [{ content: { parts }, finishReason: 'STOP' }],
      usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 10, thoughtsTokenCount: 5 },
    });

    expect(turn.blocks).toEqual([
      {
        type: 'tool_call',
        id: 'check_availability:1',
        name: 'check_availability',
        input: { service_id: 's1' },
      },
    ]);
    expect(turn.stopReason).toBe('tool_use');
    expect(turn.usage).toEqual({ inputTokens: 100, outputTokens: 15, costUsd: 0 });
    expect(turn.raw).toMatchObject({ parts });
  });

  it('returns plain text and skips thoughts', () => {
    const turn = toTurn({
      candidates: [
        {
          content: { parts: [{ text: 'x', thought: true }, { text: 'Hola' }] },
          finishReason: 'STOP',
        },
      ],
    });
    expect(turn.blocks).toEqual([{ type: 'text', text: 'Hola' }]);
    expect(turn.stopReason).toBe('end_turn');
  });

  it('reports blocked prompts and token limits', () => {
    expect(toTurn({ promptFeedback: { blockReason: 'SAFETY' } }).stopReason).toBe('refusal');
    expect(toTurn({ candidates: [{ finishReason: 'MAX_TOKENS' }] }).stopReason).toBe('max_tokens');
  });
});

describe('geminiLanguageModel', () => {
  it('sends the system prompt, tools and a tool round trip with the configured model', async () => {
    const { send, calls } = fakeFetch({
      candidates: [{ content: { parts: [{ text: 'Listo' }] }, finishReason: 'STOP' }],
    });
    const model = geminiLanguageModel({ apiKey: 'k', model: 'gemini-test', fetch: send });
    const firstTurn = toTurn({
      candidates: [
        {
          content: {
            parts: [
              {
                functionCall: { id: 'g1', name: 'check_availability', args: {} },
                thoughtSignature: 'sig',
              },
            ],
          },
        },
      ],
    });

    const turn = await model.respond(
      request([
        { role: 'user', text: '¿Hay turno mañana?' },
        { role: 'model_turn', turn: firstTurn },
        {
          role: 'tool_results',
          results: [{ callId: 'g1', content: '{"slots":[]}', isError: false }],
        },
      ]),
    );

    expect(turn.blocks).toEqual([{ type: 'text', text: 'Listo' }]);
    const [call] = calls;
    expect(call?.url).toContain('/models/gemini-test:generateContent');
    expect(call?.headers['x-goog-api-key']).toBe('k');
    expect(call?.body).toMatchObject({
      systemInstruction: { parts: [{ text: 'Eres la recepcionista.' }, { text: 'Hoy es lunes.' }] },
      tools: [{ functionDeclarations: [{ name: 'check_availability' }] }],
      contents: [
        { role: 'user', parts: [{ text: '¿Hay turno mañana?' }] },
        {
          role: 'model',
          parts: [
            { functionCall: { id: 'g1', name: 'check_availability' }, thoughtSignature: 'sig' },
          ],
        },
        {
          role: 'user',
          parts: [
            {
              functionResponse: {
                id: 'g1',
                name: 'check_availability',
                response: { result: { slots: [] } },
              },
            },
          ],
        },
      ],
    });
  });

  it('names synthesized calls on their results without an id', async () => {
    const { send, calls } = fakeFetch({
      candidates: [{ content: { parts: [] }, finishReason: 'STOP' }],
    });
    const model = geminiLanguageModel({ apiKey: 'k', fetch: send });
    const firstTurn = toTurn({
      candidates: [{ content: { parts: [{ functionCall: { name: 'check_availability' } }] } }],
    });

    await model.respond(
      request([
        { role: 'model_turn', turn: firstTurn },
        {
          role: 'tool_results',
          results: [{ callId: 'check_availability:1', content: 'Slot taken', isError: true }],
        },
      ]),
    );

    const contents = calls[0]?.body.contents as { parts: unknown[] }[];
    expect(contents[1]?.parts).toEqual([
      { functionResponse: { name: 'check_availability', response: { error: 'Slot taken' } } },
    ]);
  });

  it('retries while Gemini is overloaded', async () => {
    const statuses = [503, 200];
    const send = (async () =>
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'Hola' }] }, finishReason: 'STOP' }],
        }),
        { status: statuses.shift() },
      )) as unknown as typeof fetch;
    const model = geminiLanguageModel({ apiKey: 'k', fetch: send, retryDelayMs: 0 });

    const turn = await model.respond(request([{ role: 'user', text: 'hola' }]));

    expect(turn.blocks).toEqual([{ type: 'text', text: 'Hola' }]);
    expect(statuses).toEqual([]);
  });

  it('throws a typed error once the retries run out', async () => {
    const { send, calls } = fakeFetch({ error: { message: 'quota' } }, 429);
    const model = geminiLanguageModel({ apiKey: 'k', fetch: send, retryDelayMs: 0 });
    await expect(model.respond(request([{ role: 'user', text: 'hola' }]))).rejects.toBeInstanceOf(
      GeminiApiError,
    );
    expect(calls).toHaveLength(3);
  });

  it('does not retry a bad request', async () => {
    const { send, calls } = fakeFetch({ error: { message: 'bad' } }, 400);
    const model = geminiLanguageModel({ apiKey: 'k', fetch: send, retryDelayMs: 0 });
    await expect(model.respond(request([{ role: 'user', text: 'hola' }]))).rejects.toBeInstanceOf(
      GeminiApiError,
    );
    expect(calls).toHaveLength(1);
  });
});
