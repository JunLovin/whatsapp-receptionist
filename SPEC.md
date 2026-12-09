# WhatsApp AI Receptionist — Project Specification

> Code, identifiers and commits are in English. The UI and the bot's messages are in Spanish.

---

## 1. What it is

A WhatsApp assistant for **small appointment-based businesses** (medical practices, dentists, barbershops, beauty salons). It serves their customers on WhatsApp 24/7:

- answers frequently asked questions (opening hours, prices, location, services) using **only** the information the business provided;
- **books, reschedules and cancels appointments** against real availability;
- **hands the conversation to a human** when it does not know the answer, when the customer asks for one, or when it detects a sensitive topic;
- gives the owner a **web panel** to edit the business information and see conversations, appointments and metrics.

**Demo niche:** a fictional dental clinic in Quito, Ecuador ("Clínica Dental Sonríe").

**Two goals:**

1. A portfolio project with real metrics and a demo anyone can try.
2. The base of a product sold to several businesses (setup fee + monthly fee). That is why it is **multi-tenant from day one**.

---

## 2. Hard constraints

### WhatsApp policy

Since January 15, 2026, Meta prohibits **general-purpose AI chatbots** on the WhatsApp Business Platform. Customer service, appointment, support and sales bots for a specific business are allowed. Therefore:

- The agent **only** talks about the business. Off-topic requests ("write me a poem", "help me with my homework") get a polite reply that it can only help with the clinic.
- This is enforced in the system prompt **and** covered by tests.

### Message costs

Since October 1, 2026, Meta also charges per message for replies inside the 24-hour window (service messages). Therefore:

- Every outbound message is recorded with its category, to compute the cost per tenant.
- The agent answers in **a single message** whenever possible (not three messages in a row).
- Outside the 24-hour window only **approved templates** are sent (appointment reminders).

### Data and privacy

- Meet the basics of Ecuador's Personal Data Protection Law (LOPDP): store only what is needed, allow a customer's data to be deleted, never use conversations for anything else.
- **Never** give diagnoses or medical advice. Questions about symptoms get "the doctor should take a look" and an offer to book an appointment.
- Secrets live in environment variables, never in the repository.

---

## 3. Stack

| Layer              | Technology                                                                                                                  |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| Language           | TypeScript (strict) across the project                                                                                      |
| Monorepo           | pnpm workspaces (`apps/api`, `apps/web`, `packages/core`)                                                                   |
| API / webhook      | Node + Hono                                                                                                                 |
| Admin panel + demo | Next.js (App Router) + Tailwind                                                                                             |
| Database and auth  | Supabase (Postgres + Auth + Row Level Security)                                                                             |
| Migrations         | Supabase SQL migrations (chosen over Drizzle, see [ARCHITECTURE.md](ARCHITECTURE.md#decision-log))                          |
| AI                 | Claude API with tool use (`@anthropic-ai/sdk`). Default model: `claude-haiku-5-5` (cheap and fast), configurable per tenant |
| WhatsApp           | Meta's official WhatsApp Cloud API (no unofficial libraries such as Baileys or whatsapp-web.js: they get the number banned) |
| Queue / jobs       | Jobs table in Postgres or pg-boss (reminders and retries)                                                                   |
| Tests              | Vitest                                                                                                                      |
| Deploy             | API on Railway/Fly.io, web on Vercel, database on Supabase                                                                  |

---

## 4. Architecture

```
WhatsApp ──webhook──▶ apps/api ──▶ packages/core (agent) ──▶ Claude API
   ▲                      │                 │
   │                      ▼                 ▼
   └──── send ◀────── Cloud API       Supabase (tenants, conversations,
                                       appointments, knowledge base)
                                            ▲
Web simulator (demo) ─────────────────────┘   apps/web (admin panel)
```

**Key rule:** the agent (`packages/core`) knows nothing about WhatsApp. It receives a normalized message and returns a reply. Two channels use it:

1. **WhatsApp** (production).
2. **Web simulator**: a WhatsApp-style chat at `apps/web` `/demo` that calls the same agent. It allows development without depending on Meta and lets prospective customers try the bot from the portfolio.

---

## 5. Data model (minimum)

- `tenants`: id, name, time zone, WhatsApp number (`phone_number_id`), AI model, personality prompt, active.
- `tenant_users`: owners and staff with panel access (role: `owner` / `staff`).
- `knowledge_items`: questions/answers and business facts (hours, prices, address, policies). Plain text editable from the panel.
- `services`: name, duration in minutes, price, active.
- `availability_rules`: weekly schedule per day + exceptions (holidays, vacations).
- `contacts`: phone, name, consent, created at.
- `conversations`: contact, status (`bot` | `human` | `closed`), last activity, end of the 24-hour window.
- `messages`: direction (in/out), content, author (`contact` | `bot` | `human`), WhatsApp message id (unique), category and estimated cost, tokens used.
- `appointments`: contact, service, start, end, status (`booked` | `cancelled` | `completed` | `no_show`), created by (`bot` | `human`).
- `handoffs`: conversation, reason, created at, resolved at.

Every table has `tenant_id` and **RLS enabled**: a business can never see another business's data. A test must prove it.

---

## 6. The agent

### Tools (tool use)

| Tool                                                 | What it does                                                                                                              |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `search_business_info(query)`                        | Searches the tenant's `knowledge_items` and `services`. Starts with Postgres full-text search; embeddings only if needed. |
| `check_availability(service_id, date_from, date_to)` | Returns free slots based on the rules and existing appointments.                                                          |
| `book_appointment(service_id, start, contact_name)`  | Creates the appointment. Validates the slot is still free (transaction, no double booking).                               |
| `list_my_appointments()`                             | Upcoming appointments of the current contact.                                                                             |
| `reschedule_appointment(appointment_id, new_start)`  | Reschedules.                                                                                                              |
| `cancel_appointment(appointment_id)`                 | Cancels.                                                                                                                  |
| `handoff_to_human(reason)`                           | Sets the conversation to `human`, notifies the owner and tells the customer someone will reply soon.                      |

### System prompt rules

- Answer only with information returned by the tools. If it is not there: "No tengo ese dato, te comunico con alguien del equipo" → `handoff_to_human`.
- Never invent prices, opening hours or availability.
- Confirm the details before booking ("¿Te agendo limpieza dental el jueves 15 a las 10:00?").
- Relative dates ("mañana", "el viernes") are resolved in the tenant's time zone (`America/Guayaquil`).
- Tone: warm, brief, neutral Spanish, few emojis. Configurable per tenant.
- Off-topic → decline politely and steer back to the business (Meta policy).
- Symptoms or medical emergencies → no advice; offer an appointment and, for emergencies, give the clinic's phone number.
- If the customer writes "humano", "persona", "asesor" or similar → immediate handoff.

### Conversation context

- Send Claude the last N messages (configurable, e.g. 20) plus a summary when the conversation is long.
- If the conversation is in `human` status, the bot does **not** reply.

---

## 7. WhatsApp integration

- `GET /webhooks/whatsapp`: webhook verification (`hub.challenge`).
- `POST /webhooks/whatsapp`:
  - verify the `X-Hub-Signature-256` signature with the app secret;
  - respond 200 **fast** and process in the background;
  - **idempotency**: Meta retries, so any `wa_message_id` already processed is ignored;
  - support text. Audio, image, location and stickers get "por ahora solo puedo leer texto" (audio transcription is V2);
  - process messages from the same contact in order (do not reply twice in parallel when a customer sends three messages in a row: group them for a few seconds).
- Send messages through the Cloud API, with retries and backoff on 5xx and rate-limit errors.
- **Appointment reminder** template 24 hours before (scheduled job), with "Confirmar" / "Reprogramar" buttons.
- Mark messages as read and show "typing..." while the agent thinks, if the API allows it.

---

## 8. Admin panel (`apps/web`)

1. **Login** (Supabase Auth, email + magic link).
2. **Conversations**: list with status; chat view; "Tomar conversación" (switch to `human`) and "Devolver al bot" buttons. The owner can reply from the panel.
3. **Appointments**: weekly calendar view + list; create, edit and cancel manually.
4. **Business information**: CRUD for `knowledge_items`, `services`, schedules and exceptions.
5. **Settings**: name, bot tone, welcome message, WhatsApp number.
6. **Metrics** (later used in the portfolio case study):
   - conversations handled;
   - % resolved without a human;
   - appointments booked by the bot;
   - average response time;
   - messages sent and estimated cost (Meta + Claude tokens) for the month.

Clean design, in Spanish. Responsive: owners will open it on their phones.

---

## 9. Public demo

- `/demo` route with the WhatsApp-style simulator connected to the "Clínica Dental Sonríe" tenant with sample data.
- Per-IP rate limit and a daily message cap, so nobody can run up the API bill.
- Demo appointments are deleted automatically every 24 hours.
- A short banner: "Demo: así atendería tu negocio por WhatsApp. ¿Lo quieres para el tuyo?" → link to saidr.dev.

---

## 10. Out of scope (MVP)

Payments, voice notes, marketing campaigns, Google Calendar integration, multiple languages, mobile app, RAG with embeddings, automated tenant billing. Tracked in [ROADMAP.md](ROADMAP.md).

---

## 11. Phases

Each phase ends with: green tests, no lint errors, an updated README and a commit. **Each phase is reviewed and approved before the next one starts.**

| Phase               | Deliverable                                                                                                                                                                                                             |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0. Setup            | Monorepo, strict TypeScript, lint/format, Vitest, `.env.example`, local Supabase, basic CI (GitHub Actions).                                                                                                            |
| 1. Data             | Schema, migrations, RLS, demo clinic seed, tenant isolation test.                                                                                                                                                       |
| 2. Agent            | `packages/core`: tool-use loop, tools, system prompt. Tests with sample conversations (FAQ, booking, rescheduling, cancelling, off-topic, asking for a human, medical question). Unit tests use a mocked Claude client. |
| 3. Simulator        | `/demo` working end to end against the real agent. **Demo-ready from here.**                                                                                                                                            |
| 4. WhatsApp         | Webhook, signature, idempotency, message grouping, sending with retries. Tested with Meta's test number.                                                                                                                |
| 5. Panel            | Login, conversations + handoff, appointments, business info, settings.                                                                                                                                                  |
| 6. Jobs and metrics | Template reminders, demo cleanup, metrics page and cost calculation.                                                                                                                                                    |
| 7. Deploy           | API, web and database in production, domain, logs and basic error alerts. README guide to onboard a new business in under 30 minutes.                                                                                   |

---

## 12. Definition of done

- A stranger opens `/demo`, asks for prices and books an appointment in under a minute, without errors.
- The bot never invents a price or a time slot that is not in the database (tests prove it).
- Two quick messages in a row produce **one** reply, not two.
- A repeated webhook does not produce a duplicate reply.
- A business cannot see another business's data (RLS test).
- Onboarding a new business is documented step by step.
