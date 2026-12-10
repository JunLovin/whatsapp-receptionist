# Deploy

The first production deploy, step by step. After it, merging into `main` deploys everything on its own.

| Piece    | Host           | Address                                 |
| -------- | -------------- | --------------------------------------- |
| Web      | Vercel         | `https://recepcionista.saidr.dev`       |
| API      | Railway        | `https://api.recepcionista.saidr.dev`   |
| Database | Supabase cloud | Postgres, Auth and RLS                  |
| Errors   | Sentry         | Two projects: API and web, email alerts |

Replace the domains with yours if you fork the project. Plan on about an hour, most of it waiting on Meta.

## 1. Supabase

1. Create a project in a South America region (São Paulo is the closest to Ecuador). Save the database password.
2. Apply the migrations from your machine:

   ```bash
   pnpm exec supabase login
   pnpm exec supabase db push --remote=<project-ref>
   ```

   `<project-ref>` is the id in the project's URL.
3. Load the demo clinic once. Copy the **session pooler** connection string from _Connect_ (port 5432, IPv4) and run:

   ```bash
   psql "<session pooler URL>" -f supabase/seed.sql
   ```
4. In _Authentication → URL Configuration_:
   - **Site URL:** `https://recepcionista.saidr.dev`
   - **Redirect URLs:** `https://recepcionista.saidr.dev/auth/callback`
5. In _Authentication → Emails → SMTP Settings_, set a custom SMTP server (for example [Resend](https://resend.com)). Supabase's built-in email sends only a few messages an hour, which is not enough for sign-in links.
6. In the GitHub repository's _Settings → Secrets and variables → Actions_, add:

   | Secret                  | Value                                                          |
   | ----------------------- | -------------------------------------------------------------- |
   | `SUPABASE_ACCESS_TOKEN` | A personal token from _supabase.com → Account → Access Tokens_ |
   | `SUPABASE_PROJECT_REF`  | The project ref                                                |
   | `SUPABASE_DB_PASSWORD`  | The database password                                          |

   From now on the **Database** workflow applies new migrations on every push to `main`. Without these secrets it skips with a notice.

## 2. Sentry

Create two projects, **Node.js** for the API and **Next.js** for the web, and copy each DSN. Sentry's default alert rule emails you on every new issue.

The SDKs send only the error and its stack trace: user data, headers, bodies, cookies, query strings and local variables are turned off, so message text and phone numbers stay out of Sentry.

## 3. Railway (API)

1. Create a project from the GitHub repository. Railway finds the `Dockerfile` at the root; leave the root directory empty.
2. In the service's _Settings_:
   - **Branch:** `main`, with **Wait for CI** on, so the API deploys only after the checks on `main` pass, migrations included.
   - **Healthcheck path:** `/health`
   - **Restart policy:** on failure
   - **Replicas:** 1. The API keeps message grouping in memory (see [ARCHITECTURE.md](ARCHITECTURE.md#production)).
   - **Custom domain:** `api.recepcionista.saidr.dev`, then add the CNAME record Railway shows to your DNS.
3. Set the variables:

   | Variable                              | Value                                                                                |
   | ------------------------------------- | ------------------------------------------------------------------------------------ |
   | `DATABASE_URL`                        | The Supabase **session pooler** URL. The direct URL is IPv6 only                     |
   | `ANTHROPIC_API_KEY`                   | A key from the Claude Console                                                        |
   | `SUPABASE_URL`                        | `https://<project-ref>.supabase.co`                                                  |
   | `SUPABASE_SECRET_KEY`                 | _Project Settings → API Keys_, a secret key                                          |
   | `WEB_ORIGIN`                          | `https://recepcionista.saidr.dev`                                                    |
   | `CLIENT_IP_HEADER`                    | `x-real-ip`, the header Railway's edge sets to the visitor's IP                      |
   | `SENTRY_DSN`                          | The API project's DSN                                                                |
   | `RAILWAY_DEPLOYMENT_DRAINING_SECONDS` | `30`: time between `SIGTERM` and `SIGKILL`; the API needs up to 20 to finish replies |
   | `WHATSAPP_ACCESS_TOKEN`               | The system user token (step 5)                                                       |
   | `WHATSAPP_APP_SECRET`                 | _App settings → Basic → App secret_                                                  |
   | `WHATSAPP_VERIFY_TOKEN`               | A random string you choose                                                           |
   | `WHATSAPP_REMINDER_TEMPLATE`          | `appointment_reminder`, once Meta approves it (step 5)                               |
   | `DEMO_DAILY_MESSAGE_LIMIT`            | Optional, default `1000`                                                             |

   Railway sets `PORT` itself.

## 4. Vercel (web)

1. Import the GitHub repository and set **Root Directory** to `apps/web`. Vercel detects Next.js and pnpm.
2. Set the variables:

   | Variable                               | Value                                          |
   | -------------------------------------- | ---------------------------------------------- |
   | `NEXT_PUBLIC_API_URL`                  | `https://api.recepcionista.saidr.dev`          |
   | `NEXT_PUBLIC_SUPABASE_URL`             | `https://<project-ref>.supabase.co`            |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | _Project Settings → API Keys_, publishable key |
   | `NEXT_PUBLIC_SENTRY_DSN`               | The web project's DSN                          |

3. Add the domain `recepcionista.saidr.dev` and the DNS record Vercel shows.

Vercel deploys every push to `main` without waiting for the Database workflow, so a migration must never break the code that is already running. Keep migrations additive: add a column in one release, use it in the next.

## 5. Meta

The local setup in the [README](README.md#connect-whatsapp) uses a temporary token that expires in 24 hours. Production needs a permanent one.

1. In _Business Settings → Users → System users_, add an admin system user. Assign it the app and the WhatsApp account with full control, then **Generate token** with the `whatsapp_business_messaging` and `whatsapp_business_management` permissions and no expiry. That is `WHATSAPP_ACCESS_TOKEN`.
2. In the app's _WhatsApp → Configuration_, set:
   - **Callback URL:** `https://api.recepcionista.saidr.dev/webhooks/whatsapp`
   - **Verify token:** your `WHATSAPP_VERIFY_TOKEN`
   - Subscribe to the `messages` field.
3. Switch the app to **Live** mode (it asks for a privacy policy URL).
4. Create the reminder template as described in the [README](README.md#turn-on-appointment-reminders) and set `WHATSAPP_REMINDER_TEMPLATE` once it is approved.
5. Each business's number is added with [ONBOARDING.md](ONBOARDING.md).

## 6. Check it

1. `curl https://api.recepcionista.saidr.dev/health` answers `{"status":"ok"}`.
2. Open `https://recepcionista.saidr.dev/demo` and book an appointment with the bot.
3. Give yourself access to the demo clinic (see [Run the scripts against production](ONBOARDING.md#run-the-scripts-against-production)), then sign in at `/login`.
4. Write to a linked WhatsApp number and get an answer.
5. Send a test error to the API's Sentry project:

   ```bash
   cd apps/api
   SENTRY_DSN=<api dsn> node --import ./src/instrument.ts --input-type=module \
     -e "import * as Sentry from '@sentry/node'; Sentry.captureException(new Error('Sentry test')); await Sentry.flush(3000);"
   ```
6. Check that a visitor cannot fake their IP to dodge the demo rate limit (10 messages a minute). Send 11 demo messages at once, each with a different fake header:

   ```bash
   for i in $(seq 1 11); do
     curl -s -o /dev/null -w "%{http_code}\n" https://api.recepcionista.saidr.dev/demo/messages \
       -H "content-type: application/json" -H "x-real-ip: 198.51.100.$i" \
       -d '{"sessionId":"9f1c2b3a-4d5e-4f60-8a71-b2c3d4e5f601","text":"Hola"}' &
   done; wait
   ```

   One answer must be `429`. If all eleven are `200`, Railway passed the fake header through and the API needs another way to read the client IP.

## Day to day

- **Deploys:** merge into `main`. The Database workflow migrates, Railway waits for the checks and then swaps the API, Vercel deploys the web.
- **Logs:** Railway's _Deployments → Logs_ for the API, Vercel's _Logs_ for the web.
- **Rollback:** _Redeploy_ an earlier deployment in Railway or Vercel. Migrations do not roll back; fix forward with a new one.
