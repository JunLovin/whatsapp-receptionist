# Roadmap

## MVP

The MVP is built in phases. Each phase ships with green tests, a clean lint and updated docs, and is reviewed before the next one starts. Details in [SPEC.md](SPEC.md#11-phases).

| Phase               | Deliverable                                                                                          | Status  |
| ------------------- | ---------------------------------------------------------------------------------------------------- | ------- |
| 0. Setup            | Monorepo, strict TypeScript, Biome, Vitest, env examples, local Supabase, CI                         | Done    |
| 1. Data             | Schema, migrations, RLS, demo clinic seed, tenant isolation test                                     | Done    |
| 2. Agent            | `packages/core`: tool-use loop, tools, system prompt, conversation tests with a mocked Claude client | Done    |
| 3. Simulator        | `/demo` working end to end against the real agent                                                    | Next    |
| 4. WhatsApp         | Webhook, signature check, idempotency, message grouping, sending with retries                        | Planned |
| 5. Panel            | Login, conversations and handoff, appointments, business info, settings                              | Planned |
| 6. Jobs and metrics | Appointment reminders, demo cleanup, metrics and cost tracking                                       | Planned |
| 7. Deploy           | Production API, web and database, domain, logs and alerts, tenant onboarding guide                   | Planned |

## After the MVP

Out of scope for the MVP, in no particular order:

- Payments
- Voice notes (audio transcription)
- Marketing campaigns
- Google Calendar integration
- Multiple languages
- Mobile app
- Retrieval with embeddings (RAG)
- Automated billing of tenants
- Multiple staff members or chairs per business (parallel appointments)
- Summaries of long conversations (the agent reads the last 20 messages)
