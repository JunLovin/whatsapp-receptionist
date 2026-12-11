# Architecture

This document describes how the system is structured and why. Sections marked **(planned)** describe the target shape; they become concrete as each [roadmap](ROADMAP.md) phase lands.

## Overview

```mermaid
flowchart LR
  WA[WhatsApp Cloud API]
  SIM["Web simulator (/demo)"]
  PANEL[Admin panel]

  subgraph api [apps/api]
    IN["Inbound adapters<br/>(HTTP: webhook, simulator)"]
    CORE["packages/core<br/>(agent + use cases)"]
    OUT["Outbound adapters<br/>(Postgres, Claude, WhatsApp)"]
    IN --> CORE --> OUT
  end

  WA -- webhook --> IN
  SIM --> IN
  OUT -- send message --> WA
  OUT --> DB[(Supabase Postgres)]
  OUT --> LLM[Claude API]
  PANEL -- "reads (RLS)" --> DB
  PANEL -- actions --> IN
```

One agent serves two channels: WhatsApp in production and a web simulator for development and the public demo. The agent never knows which channel a message came from.

## Hexagonal architecture

The code follows ports and adapters. Business rules sit in the middle and depend on nothing; everything that talks to the outside world plugs in from the edges.

| Layer                | Contains                                                                                                                                                                                                               | May depend on                           |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| **Domain**           | Entities, value objects and domain errors: tenant, appointment, time slot, conversation status. Pure functions, no I/O.                                                                                                | Nothing                                 |
| **Application**      | Use cases (handle an incoming message, book an appointment, hand off to a human) and the **ports** they need, as TypeScript interfaces: repositories, language model, message sender, clock.                           | Domain                                  |
| **Adapters**         | Implementations of ports and the entry points that call use cases. **Inbound**: Hono routes for the WhatsApp webhook and the simulator. **Outbound**: Postgres repositories, Claude client, WhatsApp Cloud API client. | Application, Domain, external libraries |
| **Composition root** | `apps/api/src/main.ts`: builds the adapters, injects them into the use cases and starts the server.                                                                                                                    | Everything                              |

### The dependency rule

Dependencies point inward only. `packages/core` never imports Hono, Supabase, the Anthropic SDK, WhatsApp code or Node-specific APIs. That gives three properties the project relies on:

- **Two channels, one agent.** WhatsApp and the simulator are just two inbound adapters.
- **Fast, deterministic tests.** Use cases run against in-memory fakes and a mocked language model; no network, no database.
- **Replaceable providers.** Changing the LLM, the messaging provider or the database touches one adapter.

### Workspaces

| Workspace       | Role                                                                    | Status                                                                   |
| --------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `apps/api`      | Hono server: inbound HTTP adapters, outbound adapters, composition root | Demo endpoint, WhatsApp webhook and client, Claude and Postgres adapters |
| `apps/web`      | Next.js: admin panel and `/demo` simulator (Spanish UI)                 | Landing page, `/demo` chat, admin panel                                  |
| `packages/core` | Domain, use cases and ports, including the agent's tool-use loop        | Agent and tools                                                          |
| `supabase/`     | Local stack config, SQL migrations, RLS policies, seed, pgTAP tests     | Schema and RLS                                                           |

Layout:

```
packages/core/src/
  domain.ts                    entities and domain errors
  ports.ts                     interfaces the adapters implement
  handle-incoming-message.ts   the use case every channel calls
  agent/                       system prompt, tools and the tool-use loop
packages/core/test/            sample conversations against fakes of every port
apps/api/src/
  http/                        inbound adapters: the demo route, its rate limiter, the panel reply route
  whatsapp/                    WhatsApp adapters: webhook, reply dispatcher, Cloud API client
  adapters/                    outbound adapters: anthropic, postgres, supabase auth
  container.ts                 wires the outbound adapters into the use case
  app.ts                       Hono app: routes and CORS
  jobs.ts                      the 5-minute timer: demo cleanup and appointment reminders
  main.ts                      composition root: config, limits, jobs and the HTTP server
apps/web/src/
  app/demo/                    the simulator chat
  app/login/, app/auth/        magic-link sign-in
  app/panel/                   the admin panel: conversations, appointments, business, metrics, settings
  lib/supabase/                Supabase clients and the generated database types
  proxy.ts                     refreshes the session and guards /panel
apps/api/eval/                 prompt eval against the real model
```

## Message flow

What happens when a customer writes on WhatsApp:

1. Meta calls `POST /webhooks/whatsapp`. The webhook checks `X-Hub-Signature-256` (HMAC-SHA256 of the raw body with the app secret) and resolves the tenant from `metadata.phone_number_id`.
2. Each message goes to the _record incoming message_ use case. It is stored keyed by its unique `wa_message_id`, so a delivery Meta retries is a no-op, and it renews the conversation's 24-hour window. Text is stored as is; other types as `[audio]`, `[image]` and so on, which the agent answers by asking for text.
3. The webhook answers 200 once every message is stored. If storing fails it answers 500 and Meta retries.
4. The dispatcher waits 3 seconds after a contact's last message, so three quick messages get one reply, and runs one reply at a time per contact.
5. The reply job marks the latest message as read with the typing indicator, then calls the _reply to contact_ use case. It stops if a person handles the conversation or nothing new arrived; otherwise it runs the agent over the last 20 messages (see below) and stores the reply with its category and token usage.
6. The Cloud API client sends the reply, retrying transient failures.

Customers who use a WhatsApp username may arrive without a phone number. They are keyed by their business-scoped user ID (`bsuid:<id>`), and replies are addressed with `recipient` instead of `to`.

The simulator calls _handle incoming message_, which records and replies in one step, through its own route.

## The simulator

`/demo` in the web app is a chat in the style of a messaging app that talks to the real agent and the demo clinic through `POST /demo/messages` on the API. In production it runs on Gemini or not at all (decision #18).

- **Sessions as contacts.** The browser keeps a random session id (and the chat) in `localStorage`. The API maps it to the contact `demo:<sessionId>` of the demo tenant, so no personal data is involved. "Nueva conversación" simply starts a new id.
- **Handoffs.** The use case returns `{ reply, handedOff }`. Once a conversation is handed off, the chat says nobody will answer in the demo and offers a new conversation.
- **Protection against abuse and cost** (SPEC §9):

  | Limit        | Value                                    | Where                                            |
  | ------------ | ---------------------------------------- | ------------------------------------------------ |
  | Message size | 1–500 characters, 2 KB body              | Validation in the route                          |
  | Per IP       | 10 messages a minute, 60 a day           | In-memory sliding window                         |
  | Whole demo   | `DEMO_DAILY_MESSAGE_LIMIT` (1,000) a day | Count of today's customer messages in `messages` |
  | Origins      | `WEB_ORIGIN` only                        | CORS                                             |

- **Failures** of the model or the database are logged; the visitor gets a short Spanish notice, never details.
- **Cleanup.** Demo visitors with no activity in 24 hours are deleted with their conversations, messages and appointments (see Jobs below).

## The agent

`runAgent` in `packages/core` is a plain loop: call the model, run the tools it asks for, send the results back, until it answers in text. The model sits behind the `LanguageModel` port, so the core never sees the Anthropic SDK; the adapter passes provider-specific blocks (such as thinking blocks) back unchanged through an opaque `raw` field.

| Tool                     | Does                                                                     |
| ------------------------ | ------------------------------------------------------------------------ |
| `search_business_info`   | Full-text search on knowledge items, plus services, prices and hours     |
| `check_availability`     | Free start times for a service, at most 14 days at a time                |
| `book_appointment`       | Books a free slot and saves the customer's name                          |
| `list_my_appointments`   | Upcoming appointments of the customer                                    |
| `reschedule_appointment` | Moves one of the customer's appointments to a free slot                  |
| `cancel_appointment`     | Cancels one of the customer's appointments                               |
| `handoff_to_human`       | Sets the conversation to `human`; the bot stays silent until handed back |

- **Tools act only for the current customer.** The contact comes from the conversation, never from the model's input, so a customer cannot read, move or cancel someone else's appointment by guessing an id.
- **Failures become answers.** A taken slot, an unknown id or invalid input returns an error result the model can explain to the customer. A refusal, a cut-off answer or more than six model calls in one reply sends a fixed message and hands off to a human.
- **Rules live in the system prompt** (SPEC §6): only facts from tools, confirm before acting, no medical advice, decline off-topic requests, hand off on request. The tenant's personality is appended.
- **Dates:** the model gets the local date and time and a 14-day calendar with weekday names, and speaks in local times (`2027-01-04T09:30`). Postgres converts them with the tenant's time zone.
- **Cost:** the tools and the system prompt form a cached prefix per tenant; the date context follows it. Effort is `low`, which fits short customer-service turns.

## Data model

```mermaid
erDiagram
  tenants ||--o{ tenant_users : "has members"
  tenants ||--o{ knowledge_items : "knows"
  tenants ||--o{ services : "offers"
  tenants ||--o{ availability_rules : "opens"
  tenants ||--o{ availability_exceptions : "closes"
  tenants ||--o{ contacts : "serves"
  contacts ||--o{ conversations : "opens"
  conversations ||--o{ messages : "contains"
  conversations ||--o{ handoffs : "escalates"
  contacts ||--o{ appointments : "books"
  services ||--o{ appointments : "is booked as"
```

The schema lives in [`supabase/migrations`](supabase/migrations) and the demo clinic in [`supabase/seed.sql`](supabase/seed.sql).

- **Time:** availability rules are local `time` values read in the tenant's time zone (`weekday` 0 is Sunday, as in JavaScript and Postgres). Appointments are `timestamptz`.
- **Money:** prices are integer cents; message costs (`cost_usd` for Meta, `ai_cost_usd` for Claude) are `numeric` USD.
- **Messages** record their `author` (`contact`, `bot`, `human`); the direction follows from it, so it is not stored separately.
- **Hours and prices have one source:** `availability_rules` and `services`. Knowledge items hold everything else, so the two never disagree.
- **Agent functions** live in the `private` schema, which the Data API does not expose, and only the API's database connection can run them: `search_knowledge` (Spanish full-text search, accent-insensitive, matching word prefixes), `available_slots`, `book_appointment` and `reschedule_appointment`.

### Guarantees enforced by the database

| Guarantee                         | Mechanism                                                                                         |
| --------------------------------- | ------------------------------------------------------------------------------------------------- |
| Tenants are isolated              | Row Level Security on every table; composite foreign keys keep every reference inside one tenant  |
| No double booking                 | Exclusion constraint on `(tenant_id, tstzrange(starts_at, ends_at))` for booked appointments      |
| Webhook retries are harmless      | `messages.wa_message_id` is unique                                                                |
| One open conversation per contact | Partial unique index on `conversations (contact_id) where status <> 'closed'`                     |
| Right to erasure (LOPDP)          | Deleting a contact cascades to their conversations, messages, handoffs and appointments           |
| Only offered slots can be booked  | `book_appointment` and `reschedule_appointment` accept a time only if `available_slots` offers it |

Each guarantee has a pgTAP test in [`supabase/tests`](supabase/tests), and each test is checked to fail when its guarantee is removed.

## Multi-tenancy

- Every table carries `tenant_id`, and composite foreign keys such as `(tenant_id, contact_id) → contacts (tenant_id, id)` make it impossible to link rows of different tenants, even with the service role.
- **Row Level Security** is enabled on every table. A test fails if a table is ever added without it.
- Panel users sign in with Supabase Auth. `tenant_users` links them to their tenants, and policies check `tenant_id in (select private.member_tenant_ids())`: a `security definer` function in a schema the Data API does not expose, evaluated once per query rather than once per row.
- The `anon` role has no policies, so it can read and write nothing.
- The API uses the service role, which bypasses RLS, and scopes every query by the tenant it resolves from the WhatsApp `phone_number_id` (or the demo tenant for the simulator).
- Owners, and only owners, may update their tenant, and only the `name`, `personality_prompt`, `welcome_message` and `whatsapp_phone_number_id` columns (column grants plus a policy on `private.owner_tenant_ids()`). The model and the `active` flag stay out of the panel's reach.
- Panel accounts are invite-only: the login page never creates users, and `pnpm panel:invite` creates the user with the Auth admin API and adds the membership.

## The panel

The panel is a Next.js app that talks to Supabase **as the signed-in user**. Row Level Security already limits every table to the user's tenant, so the database is the panel's API:

- Server Components read with the user's session (`@supabase/ssr`, cookies refreshed by `proxy.ts`).
- Server Actions write the same way: services, opening hours, closed days, knowledge items, appointments, handoff status, settings, deleting a customer's data.
- Supabase Realtime streams `conversations` and `messages` under the same policies, so the conversation list and the chat refresh live.
- Manual appointments are inserted directly. The exclusion constraint rejects overlaps (shown as "Ese horario ya está ocupado"), and owners may book outside the opening hours on purpose.

The one write that goes through the API is **a reply from the owner**, because it must be sent on WhatsApp and only the API holds the WhatsApp token. `POST /panel/conversations/:id/messages`:

1. checks the user's access token with Supabase Auth, then checks their membership in the conversation's tenant;
2. calls the _reply as human_ use case;
3. that use case delivers first (WhatsApp, only inside the 24-hour window; demo visitors are only stored), then takes the conversation over and stores the reply.

A failed delivery stores nothing, so the panel never shows a message the customer did not get.

## Jobs

A timer in the API process runs every 5 minutes (and `pnpm jobs:run` runs it once):

1. **Demo cleanup.** `private.clean_demo` deletes demo visitors inactive for 24 hours. Foreign keys cascade to their conversations, messages, appointments and handoffs, so no visitor data outlives a day.
2. **Reminders**, only when `WHATSAPP_REMINDER_TEMPLATE` is set. One `update … for update skip locked … returning` claims every booked appointment that starts within 24 hours, was booked at least 24 hours before it starts and has no reminder yet; it skips demo visitors and tenants without a WhatsApp number. Then each claimed reminder is sent as a template and stored in the conversation as a `utility` message.
   - **Up to three attempts.** The claim sets `reminder_sent_at` and counts an attempt before sending. A failed send is logged and the claim released, so the next pass tries again; after three attempts the reminder is given up, so a template Meta has not approved does not fail every run forever. Two API instances cannot claim the same row.
   - **Rescheduling** also resets the attempt count.
   - **Rescheduling** clears `reminder_sent_at` through a trigger, whether the bot or the panel moved the appointment.
   - **Buttons.** A tap on "Confirmar" or "Reprogramar" arrives as a `button` message and reaches the agent as that text. The stored reminder gives the agent the context.

## Costs and metrics

Each outbound message stores its estimated cost when it is written, so later price changes do not rewrite history.

- **Meta:** `cost_usd` is the rate of the message's category (`packages/core/src/pricing.ts`: Meta's USD list rates for _Rest of Latin America_, which includes Ecuador, effective October 1, 2026). Only messages actually sent on WhatsApp carry a category; demo replies and panel replies to demo visitors cost nothing. Meta's free tiers (the first 1,000 service messages a month, utility templates inside an open window) are not deducted, so the estimate is an upper bound.
- **Claude:** the Anthropic adapter prices each call from its usage (plain input, 5-minute cache writes at 1.25×, cache reads, output) and a per-model table. The agent adds up every call of a reply into `ai_cost_usd`. A model missing from the table records no cost rather than a wrong one.

`public.panel_metrics(tenant, month)` computes the panel's numbers in SQL, for the month in the tenant's time zone. It is `security invoker`, so RLS still applies: another tenant's member gets zeros.

| Metric                    | Definition                                                                           |
| ------------------------- | ------------------------------------------------------------------------------------ |
| Conversations handled     | Conversations with a message in the month                                            |
| Resolved without a person | Those with no handoff and no message written by a person                             |
| Appointments by the bot   | Appointments the bot created in the month                                            |
| Average response time     | From a customer message to the reply that directly follows it; reminders don't count |
| Messages sent             | Messages by the bot or a person, reminders included                                  |
| Estimated cost            | Sum of `cost_usd` and `ai_cost_usd`                                                  |

## Production

| Piece    | Host                                     | Deploys                                                               |
| -------- | ---------------------------------------- | --------------------------------------------------------------------- |
| Database | Supabase cloud                           | The Database workflow runs `supabase db push` on every push to `main` |
| API      | Railway, one container from `Dockerfile` | After the checks on `main` pass                                       |
| Web      | Vercel                                   | On every push to `main`                                               |
| Errors   | Sentry, one project each for API and web | —                                                                     |

- **Order.** Railway waits for CI, so the API starts after the migrations. Vercel does not wait, so migrations stay additive: a column is added in one release and used in the next.
- **Shutdown.** On `SIGTERM` the API stops accepting requests and the job timer, sends the replies still waiting in their grouping window, waits up to 20 seconds for running ones, closes the pool and exits. Railway's draining time is set above that.
- **Client IP.** Behind Railway's proxy the socket address is the proxy's. `CLIENT_IP_HEADER=x-real-ip` makes the demo rate limit read the visitor's IP from the header Railway's edge sets. Without it, the socket address is used. It matters only when the public demo is on.
- **Errors.** `log()` in `main.ts` reports every logged failure (replies, webhooks, jobs) to Sentry; Hono route errors and Next.js server and client errors are reported too. Only the error and its stack are sent: Sentry's collection of user data, headers, bodies and variables is off, so message text and phone numbers stay out.

## Reliability rules

| Concern                         | Approach                                                                                                                                                                       |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Meta retries webhooks           | Unique constraint on `wa_message_id`; insert-or-ignore before replying                                                                                                         |
| Lost replies                    | The message is stored before Meta gets its 200; a failure before that returns 500 so Meta retries                                                                              |
| Bursts of messages              | 3-second grouping window per contact, one reply at a time per contact                                                                                                          |
| Deploys                         | Graceful shutdown sends pending replies before the old API exits                                                                                                               |
| Duplicate replies               | The reply use case answers only when the latest message is from the customer                                                                                                   |
| Double booking                  | Enforced by the database (exclusion constraint on the time range per tenant), not only by application checks                                                                   |
| Outbound failures               | Up to 3 attempts with exponential backoff and jitter on network errors, 5xx, 429 and Meta's transient codes                                                                    |
| Undelivered replies             | The bot's reply is stored first; if WhatsApp rejects it, it is marked `delivery_failed_at`, shown as "No entregado" in the panel and left out of the Meta cost and the metrics |
| 24-hour window                  | Renewed on each customer message; outside it only the approved reminder template is sent                                                                                       |
| Off-topic and medical questions | System prompt rules, sample-conversation tests, and `pnpm eval` against the real model                                                                                         |

## Decision log

Short records of the choices that shape the codebase. New decisions are appended.

### 1. Hexagonal architecture with a framework-free core

The agent must serve two channels and be testable without Meta or Anthropic. Keeping it free of framework and provider code makes both straightforward.

### 2. pnpm workspaces without Turborepo

Three workspaces do not need a build orchestrator. `pnpm -r` runs scripts across them. Revisit if CI time becomes a problem.

### 3. Biome instead of ESLint + Prettier

One tool and one config file for linting and formatting, much faster than the ESLint + Prettier pair. Type checking stays with `tsc`.

### 4. Node's native TypeScript support for the API

Node 24 runs `.ts` files by stripping types, so the API has no build step and no extra runtime (`tsx`, `ts-node`). The trade-off is erasable syntax only (no enums, no parameter properties), enforced by `erasableSyntaxOnly`, and relative imports with the `.ts` extension.

### 5. Supabase SQL migrations instead of Drizzle

The spec asked for one or the other. The schema's most important parts are SQL-native: RLS policies, an exclusion constraint against double booking, full-text search indexes and Postgres functions. Supabase migrations express them directly, run on the same CLI that powers local development, and `supabase gen types` produces TypeScript types from the real schema. Drizzle would add a second source of truth for the schema without removing the need for raw SQL. Inside the adapters, queries go through [postgres.js](https://github.com/porsager/postgres) over a direct connection: it supports transactions and calls to functions in the unexposed `private` schema, which supabase-js does not. Rows are mapped by hand; with about ten row shapes, generated types would add a codegen step for little gain.

### 6. Vitest for tests

Native TypeScript and ESM support, fast, and a single runner for every workspace.

### 7. Official WhatsApp Cloud API only

Unofficial clients (Baileys, whatsapp-web.js) violate WhatsApp's terms and get numbers banned, which is unacceptable for a product sold to businesses.

### 8. `claude-haiku-5-5` as the default model

Fast and inexpensive for short customer-service turns. The model is a per-tenant setting, so a business can opt into a larger one.

### 9. pgTAP for database tests

RLS policies and constraints are database behavior, so they are tested in the database: pgTAP files in `supabase/tests`, run by `supabase test db`, each inside a transaction that rolls back. No client library or network is involved, and nothing persists between runs. Application logic stays on Vitest.

### 10. One agenda per business

The MVP targets businesses with a single bookable agenda (one dentist, one chair), so overlapping appointments are blocked per tenant. Businesses with several staff members or chairs need a resources table and an overlap rule per resource; that is on the [roadmap](ROADMAP.md).

### 11. Availability computed in Postgres

Free slots come from `private.available_slots`: weekly rules, exceptions and booked appointments combined in one query, with time zone conversion done by Postgres. That keeps the core free of a date library, handles daylight saving time for any tenant, and lets booking reuse the same function, so a time that is not offered cannot be booked even if the model invents it. Slots start on a 30-minute grid, no sooner than the tenant's `min_notice_minutes` from now (60 by default, editable in _Ajustes_).

### 12. Manual tool loop behind a `LanguageModel` port

The SDK's tool runner would tie the core to the Anthropic SDK. A short loop behind a small port keeps the core provider-free, lets tests script the model turn by turn, and gives full control over the call cap, error results and fallbacks. Whether the prompt actually makes Claude behave is checked separately by `pnpm eval`, against the real model.

### 13. Demo protection without new infrastructure

The public demo needs a per-IP rate limit and a global daily cap, but not Redis. The per-IP limiter is an in-memory sliding window, which is enough for one API instance; it moves to Postgres if the API ever runs on several. The daily cap counts today's customer messages in the `messages` table, so a restart cannot reset the protection on the bill. The client IP comes from the socket for now; behind the production proxy it will come from the proxy's header, configured with the deploy in Phase 7.

### 14. Record first, reply later

A WhatsApp message is stored by one use case and answered by another. Storing must finish before Meta gets its 200, and it is cheap; replying calls the model and can wait. Splitting them lets the webhook answer Meta at once, lets a burst of messages get one reply that sees all of them, and makes a retried delivery harmless. The grouping and per-contact ordering run in memory on one API instance: a restart loses pending replies but never messages. If the API runs on several instances, the dispatcher moves to a job queue in Postgres.

### 15. RLS as the panel's API

The panel reads and writes through Supabase with the user's own session instead of calling endpoints on the API. The policies written in Phase 1 already say who may touch what, so every CRUD screen needs no endpoint, no extra authorization code and no second copy of the rules. The cost is that panel logic lives in Server Actions next to the pages rather than in the core; that is acceptable for plain CRUD. Anything with a side effect outside the database (sending on WhatsApp) still goes through the API and the core.

### 16. Jobs on a timer in the API, not pg_cron

Reminders need the WhatsApp token, which only the API holds, so at least one job has to run in the API. Running the demo cleanup on the same timer keeps a single mechanism to operate and test, instead of splitting jobs between pg_cron and the API. The claim with `skip locked` keeps it safe if more than one instance ever runs. The cost: jobs do not run while the API is down; the next pass catches up, because reminders look 24 hours ahead and the cleanup has no deadline.

### 17. One Railway instance with an in-memory dispatcher

The grouping window and the per-contact reply queue live in the API's memory. Railway runs one always-on container, which keeps them correct without Redis or a job table, and a graceful shutdown sends pending replies on every deploy. The cost: a crash loses replies still waiting (the messages themselves are stored), and the API cannot scale out until the dispatcher moves to a Postgres job queue. Railway was chosen over serverless hosts because the dispatcher and the job timer need a process that stays up.

### 18. The public demo runs on Gemini's free tier

A public demo on Claude lets any visitor spend the project's Claude credits, and rate limits only cap the damage. So the demo has its own receptionist, built from the same use cases and adapters but with `geminiLanguageModel` (the Gemini REST API, no SDK) when `GEMINI_API_KEY` is set. WhatsApp customers keep the Claude receptionist. In production the API serves `/demo` only with Gemini configured, and the web shows it only with `NEXT_PUBLIC_DEMO_ENABLED=true`; otherwise both answer 404. Gemini messages are recorded with an AI cost of 0. The cost: the free tier has low per-minute limits, so a busy demo answers "no disponible" more often, and Google may use free-tier prompts to improve its products, which is acceptable for a fictional clinic.
