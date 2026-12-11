# WhatsApp Receptionist

[![CI](https://github.com/JunLovin/whatsapp-receptionist/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/JunLovin/whatsapp-receptionist/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

An AI receptionist on WhatsApp for small appointment-based businesses: dental clinics, medical practices, barbershops, beauty salons. It answers customers 24/7, books real appointments and hands the conversation to a person when it should.

> **Status:** MVP complete. The public demo runs on Gemini's free tier so it costs no Claude credits; you can also run it locally: see [Try the demo](#try-the-demo). See the [roadmap](ROADMAP.md) for what comes next.

## What it does

- **Answers questions** about hours, prices, location and services using only what the business provided. It never invents a price or a time slot.
- **Books, reschedules and cancels appointments** against real availability, with double booking prevented by the database.
- **Reminds customers of their appointment** 24 hours before, with buttons to confirm or reschedule.
- **Hands off to a human** when it does not know the answer, when the customer asks, or on sensitive topics. It never gives medical advice.
- **Gives the owner a web panel** to edit business information, follow conversations, manage appointments and see the month's metrics: conversations, share resolved without a person, appointments booked by the bot, response time, and the estimated WhatsApp and AI cost.
- **Is multi-tenant from day one.** Every row belongs to a business and Postgres Row Level Security keeps businesses isolated.

The demo business is _Clínica Dental Sonríe_, a fictional dental clinic in Quito, Ecuador. Customer-facing text is in Spanish.

## How it works

```mermaid
flowchart LR
  WA[WhatsApp] -- webhook --> API[apps/api]
  SIM["Simulator (/demo)"] --> API
  API --> CORE["packages/core<br/>agent + use cases"]
  CORE --> LLM[Claude API]
  CORE --> DB[(Supabase Postgres)]
  API -- reply --> WA
  PANEL[Admin panel] --> DB
```

The agent lives in a framework-free core and knows nothing about WhatsApp. WhatsApp and the web simulator are two adapters over the same use cases, which keeps the agent easy to test and lets anyone try it from a browser. Read [ARCHITECTURE.md](ARCHITECTURE.md) for the full picture and the decision log.

## Tech stack

| Area                 | Technology                                   |
| -------------------- | -------------------------------------------- |
| Language             | TypeScript (strict)                          |
| Monorepo             | pnpm workspaces                              |
| API and webhook      | Node.js 24, Hono                             |
| Admin panel and demo | Next.js (App Router), Tailwind CSS           |
| Database and auth    | Supabase: Postgres, Auth, Row Level Security |
| AI                   | Claude API with tool use                     |
| Messaging            | WhatsApp Cloud API                           |
| Lint and format      | Biome                                        |
| Tests                | Vitest                                       |
| CI                   | GitHub Actions                               |

## Getting started

Prerequisites: Node.js 24, pnpm 11 and Docker.

```bash
git clone https://github.com/JunLovin/whatsapp-receptionist.git
cd whatsapp-receptionist
pnpm install
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
pnpm db:start
pnpm dev
```

- API: http://localhost:3001 (`GET /health`)
- Web: http://localhost:3000, demo chat at http://localhost:3000/demo
- Supabase Studio: http://localhost:54323

`pnpm db:start` applies the migrations and loads the demo clinic, _Clínica Dental Sonríe_. Stop the local database with `pnpm db:stop`.

The agent calls the Claude API. To run it against the real model, set `ANTHROPIC_API_KEY` in `apps/api/.env` (or sign in with `ant auth login`). Tests use a mocked model and need no key.

### Try the demo

1. `pnpm db:start` and set `ANTHROPIC_API_KEY` in `apps/api/.env`.
2. `pnpm dev`.
3. Open http://localhost:3000/demo and write to the clinic: ask for prices or opening hours, book an appointment, move or cancel it, or ask for a person.

Set `GEMINI_API_KEY` (and optionally `GEMINI_MODEL`, default `gemini-flash-latest`) to run the demo on Gemini instead of Claude. Only the demo uses it; WhatsApp customers always talk to Claude. In production the demo is on only when `GEMINI_API_KEY` is set on the API and `NEXT_PUBLIC_DEMO_ENABLED=true` on the web, so it never spends Claude credits. It is rate limited per IP (10 messages a minute, 60 a day) and capped at `DEMO_DAILY_MESSAGE_LIMIT` customer messages a day overall.

### Open the panel

The panel at http://localhost:3000/panel is where the business sees conversations and takes them over, manages appointments, and edits what the bot knows. Accounts are invite-only.

1. Copy the local keys from `pnpm exec supabase status`:
   - the publishable key into `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in `apps/web/.env.local`;
   - the secret key into `SUPABASE_SECRET_KEY` in `apps/api/.env`.
2. Give yourself access to the demo clinic: `pnpm panel:invite you@example.com owner` (or `staff`, who can do everything except change the settings).
3. Open http://localhost:3000/login and ask for a sign-in link. Locally the email lands in Mailpit at http://127.0.0.1:54324.

Replies written in the panel go out on WhatsApp when it is connected (below) and the customer wrote in the last 24 hours. Replies to demo visitors are only stored.

### Connect WhatsApp

The API answers on WhatsApp through Meta's official Cloud API. Meta's test number is free and is enough to try it.

1. In [Meta for Developers](https://developers.facebook.com/apps), create an app of type _Business_ and add the **WhatsApp** product. Its _API Setup_ page gives you a test number, its **phone number ID** and a temporary access token. Add your own phone as an allowed recipient there.
2. In `apps/api/.env`, set:
   - `WHATSAPP_ACCESS_TOKEN`: the access token;
   - `WHATSAPP_APP_SECRET`: _App settings → Basic → App secret_;
   - `WHATSAPP_VERIFY_TOKEN`: any random string you choose.
3. Link the number to the demo clinic: `pnpm whatsapp:link <phone_number_id>`.
4. Start the API (`pnpm dev`) and expose it over HTTPS, for example with `cloudflared tunnel --url http://localhost:3001`.
5. In _WhatsApp → Configuration_, set the callback URL to `https://<your-tunnel>/webhooks/whatsapp` with your verify token, and subscribe to the `messages` field.
6. Send a message to the test number from your phone.

Without the three `WHATSAPP_*` variables the WhatsApp routes stay off and the rest of the API works as before.

### Turn on appointment reminders

Outside WhatsApp's 24-hour window a business may only send templates that Meta approved. The reminder is one of them.

1. In _WhatsApp Manager → Message templates_, create a template:
   - **Category:** Utility. **Language:** Spanish (`es`). **Name:** for example `appointment_reminder`.
   - **Body:** `Hola {{1}}, te recordamos tu cita de {{2}} el {{3}} a las {{4}}. ¿Nos confirmas tu asistencia?`
   - **Buttons:** two quick replies, `Confirmar` and `Reprogramar`.
2. Once Meta approves it, set `WHATSAPP_REMINDER_TEMPLATE=appointment_reminder` in `apps/api/.env` (and `WHATSAPP_REMINDER_LANGUAGE` if you used another language code).

The API checks every 5 minutes. An appointment gets one reminder (a failed send is retried on the next passes, up to 3 attempts) when it starts within 24 hours and was booked at least 24 hours before it starts. A tap on a button reaches the bot as the customer's answer, so it can confirm or offer other times. `pnpm jobs:run` runs one pass by hand.

## Scripts

| Command                                    | Description                                             |
| ------------------------------------------ | ------------------------------------------------------- |
| `pnpm dev`                                 | Run the API and the web app in watch mode               |
| `pnpm build`                               | Build every workspace                                   |
| `pnpm lint`                                | Lint and check formatting with Biome                    |
| `pnpm format`                              | Fix formatting and import order                         |
| `pnpm typecheck`                           | Type-check every workspace                              |
| `pnpm test`                                | Run the unit tests with Vitest                          |
| `pnpm test:db`                             | Run the pgTAP and adapter tests against the local stack |
| `pnpm eval`                                | Run sample conversations against the real Claude model  |
| `pnpm tenant:create "<name>"`              | Create a business and print its id                      |
| `pnpm whatsapp:link <id>`                  | Link a WhatsApp phone number ID to the demo clinic      |
| `pnpm panel:invite <email> [owner\|staff]` | Give someone access to the demo clinic's panel          |
| `pnpm db:start`                            | Start the local Supabase stack (Docker)                 |
| `pnpm db:stop`                             | Stop the local Supabase stack                           |
| `pnpm db:reset`                            | Recreate the local database from migrations and seed    |
| `pnpm db:types`                            | Regenerate the database types used by the web app       |
| `pnpm jobs:run`                            | Run the demo cleanup and due reminders once             |

`whatsapp:link` and `panel:invite` take `--tenant <id>` for any other business. See [ONBOARDING.md](ONBOARDING.md).

## Project structure

```
apps/
  api/          Hono server: webhook, simulator endpoint, adapters, composition root
  web/          Next.js: admin panel and local demo
packages/
  core/         Domain, use cases, ports and the agent
supabase/
  migrations/   Schema, constraints and RLS policies
  tests/        pgTAP tests: tenant isolation and database guarantees
  seed.sql      Demo clinic data
```

## Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md): hexagonal design, message flow, multi-tenancy and decisions
- [DEPLOY.md](DEPLOY.md): the first production deploy on Supabase, Railway, Vercel and Sentry
- [ONBOARDING.md](ONBOARDING.md): a new business in under 30 minutes
- [SPEC.md](SPEC.md): product specification
- [ROADMAP.md](ROADMAP.md): phases and what comes after the MVP
- [CONTRIBUTING.md](CONTRIBUTING.md): setup, branching, commits and code standards

## License

[MIT](LICENSE) © Said Ruíz
