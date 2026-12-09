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

| Workspace       | Role                                                                    | Status          |
| --------------- | ----------------------------------------------------------------------- | --------------- |
| `apps/api`      | Hono server: inbound HTTP adapters, outbound adapters, composition root | Health endpoint |
| `apps/web`      | Next.js: admin panel and `/demo` simulator (Spanish UI)                 | Landing page    |
| `packages/core` | Domain, use cases and ports, including the agent's tool-use loop        | Phase 2         |
| `supabase/`     | Local stack config, SQL migrations, RLS policies, seed, pgTAP tests     | Schema and RLS  |

Planned layout once the core exists **(planned)**:

```
packages/core/src/
  domain/              entities, value objects, domain errors
  application/
    ports/             interfaces implemented by adapters
    use-cases/         one file per use case
apps/api/src/
  http/                inbound adapters (Hono routes)
  adapters/            outbound adapters (postgres, anthropic, whatsapp)
  main.ts              composition root
```

## Message flow (planned)

What happens when a customer writes on WhatsApp:

1. Meta calls `POST /webhooks/whatsapp`. The inbound adapter verifies `X-Hub-Signature-256`, stores the message keyed by its unique `wa_message_id` (a duplicate delivery is a no-op) and answers 200 immediately.
2. Messages from the same contact are grouped for a few seconds, so three quick messages produce one reply.
3. The adapter turns the payload into a channel-agnostic message and calls the _handle incoming message_ use case with the tenant resolved from `phone_number_id`.
4. If the conversation is in `human` status, the use case stops. Otherwise it loads recent history and runs the agent: Claude with tools (`search_business_info`, `check_availability`, `book_appointment`, …), each tool backed by a port.
5. The reply goes out through the message sender port; the outbound message is stored with its category, estimated cost and token usage.

The simulator follows the same path from step 3 on, through its own inbound route.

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
- **Money:** prices are integer cents; Meta message costs are `numeric` USD.
- **Messages** record their `author` (`contact`, `bot`, `human`); the direction follows from it, so it is not stored separately.
- **Hours and prices have one source:** `availability_rules` and `services`. Knowledge items hold everything else, so the two never disagree.

### Guarantees enforced by the database

| Guarantee                         | Mechanism                                                                                        |
| --------------------------------- | ------------------------------------------------------------------------------------------------ |
| Tenants are isolated              | Row Level Security on every table; composite foreign keys keep every reference inside one tenant |
| No double booking                 | Exclusion constraint on `(tenant_id, tstzrange(starts_at, ends_at))` for booked appointments     |
| Webhook retries are harmless      | `messages.wa_message_id` is unique                                                               |
| One open conversation per contact | Partial unique index on `conversations (contact_id) where status <> 'closed'`                    |
| Right to erasure (LOPDP)          | Deleting a contact cascades to their conversations, messages, handoffs and appointments          |

Each guarantee has a pgTAP test in [`supabase/tests`](supabase/tests), and each test is checked to fail when its guarantee is removed.

## Multi-tenancy

- Every table carries `tenant_id`, and composite foreign keys such as `(tenant_id, contact_id) → contacts (tenant_id, id)` make it impossible to link rows of different tenants, even with the service role.
- **Row Level Security** is enabled on every table. A test fails if a table is ever added without it.
- Panel users sign in with Supabase Auth. `tenant_users` links them to their tenants, and policies check `tenant_id in (select private.member_tenant_ids())`: a `security definer` function in a schema the Data API does not expose, evaluated once per query rather than once per row.
- The `anon` role has no policies, so it can read and write nothing.
- The API uses the service role, which bypasses RLS, and scopes every query by the tenant it resolves from the WhatsApp `phone_number_id` (or the demo tenant for the simulator).
- Owner-only permissions (settings, team management) arrive with the panel.

## Reliability rules (planned)

| Concern                         | Approach                                                                                                     |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Meta retries webhooks           | Unique constraint on `wa_message_id`; insert-or-ignore before processing                                     |
| Bursts of messages              | Per-contact grouping window, processed in order                                                              |
| Double booking                  | Enforced by the database (exclusion constraint on the time range per tenant), not only by application checks |
| Outbound failures               | Retries with exponential backoff on 5xx and rate-limit responses                                             |
| 24-hour window                  | Free-form replies only inside the window; approved templates outside it                                      |
| Off-topic and medical questions | System prompt rules plus tests with sample conversations                                                     |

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

The spec asked for one or the other. The schema's most important parts are SQL-native: RLS policies, an exclusion constraint against double booking, full-text search indexes and Postgres functions. Supabase migrations express them directly, run on the same CLI that powers local development, and `supabase gen types` produces TypeScript types from the real schema. Drizzle would add a second source of truth for the schema without removing the need for raw SQL. The data-access client used inside the Postgres adapters is chosen in Phase 2, where the repositories are written.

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
