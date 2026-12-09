# Contributing

Thanks for your interest in the project. This guide covers how to set it up, how work flows through branches, and the standards every change is held to.

## Prerequisites

- Node.js 24
- pnpm 11
- Docker (for the local Supabase stack)

## Setup

```bash
pnpm install
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
pnpm db:start
pnpm dev
```

## Branching model

| Branch                       | Purpose                                                                                      |
| ---------------------------- | -------------------------------------------------------------------------------------------- |
| `main`                       | Stable. Only receives release merges from `dev`.                                             |
| `dev`                        | Integration. Every change lands here first.                                                  |
| `<type>/<short-description>` | Short-lived work branches cut from `dev`, e.g. `feat/booking-tool`, `fix/webhook-signature`. |

Branch types match commit types: `feat`, `fix`, `refactor`, `test`, `docs`, `build`, `ci`, `chore`.

```
feat/booking-tool ──squash──▶ dev ──merge commit──▶ main
```

- Work branches merge into `dev` with **squash and merge**: one commit per pull request.
- `dev` merges into `main` with a **merge commit**. Squashing here would rewrite history and make `dev` and `main` diverge.
- `main` and `dev` are protected: changes arrive through pull requests with a passing CI check; force pushes and deletions are blocked.

## Commits

Follow [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<optional scope>): <imperative summary>
```

- Scopes: `api`, `web`, `core`, `db`, `ci`.
- Write in English, in the imperative mood: `add`, not `added` or `adds`.
- Keep the summary under 72 characters. Use the body to explain _why_ when it is not obvious.

Examples:

```
feat(core): add availability check tool
fix(api): reject webhooks with an invalid signature
docs: document tenant onboarding
```

## Pull requests

- Target `dev`. Only release pull requests target `main`.
- Keep them focused: one concern per pull request.
- Fill in the template: what changed, why, and how to verify it.
- CI must pass: lint, type check, tests and build.

## Code guidelines

- **TypeScript strict.** No `any`, no non-null assertions to silence the compiler, no `@ts-ignore`.
- **Respect the dependency rule.** `packages/core` never imports frameworks, SDKs or I/O. Adapters depend on the core, never the other way around. See [ARCHITECTURE.md](ARCHITECTURE.md).
- **Self-explanatory code over comments.** Names and small functions carry the meaning. Add a comment only to explain a non-obvious _why_.
- **YAGNI.** Build what the current phase needs, not what a later one might.
- **KISS.** Prefer the boring, obvious solution. Reach for the platform (Postgres constraints, web standards, Node built-ins) before a new dependency.
- **DRY.** Extract shared logic once it is actually repeated, not in anticipation.
- **Boy scout rule.** Leave the code you touch a little cleaner than you found it.
- **Language.** English for code, docs, commits and pull requests. Customer-facing text (bot replies, UI copy) is in Spanish.
- **Secrets** live in environment variables. Never commit a `.env` file; update the matching `.env.example` when adding a variable.

## Tests

- Vitest, with test files next to the code they cover (`booking.ts` → `booking.test.ts`), or in the package's `test/` folder for use-case scenarios.
- Tests that need the local database end in `.db.test.ts` and run with `pnpm test:db`.
- Every change to logic comes with tests. Fix a bug by first writing the test that reproduces it.
- Unit tests make no network calls: the language model and external APIs are replaced by fakes through their ports.

## Adding an agent tool

1. Define it in `packages/core/src/agent/tools.ts`: a name, a description and a strict schema, plus its handler. Handlers act on the conversation's tenant and contact, never on ids for those taken from the model.
2. If it needs data, add a method to a port in `packages/core/src/ports.ts` and implement it in the Postgres adapter.
3. Cover it with a sample conversation in `packages/core/test`, and with a scenario in `apps/api/eval` if it changes how the model should behave.

## Database changes

- Create every schema change as a new migration with `pnpm exec supabase migration new <name>`. Never edit a migration that has been merged.
- Every new table gets `tenant_id`, Row Level Security and policies in the same migration. A test fails if a table in `public` has RLS disabled.
- Cover new constraints and policies with pgTAP tests in `supabase/tests`, and check that each test fails without the rule it protects.
- `pnpm db:reset` rebuilds the local database from the migrations and the seed.

## Before pushing

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm test:db
pnpm build
```

`pnpm format` fixes formatting and import order.
