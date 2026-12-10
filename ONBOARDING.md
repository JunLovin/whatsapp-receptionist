# Onboard a new business

From a signed-up business to a working receptionist in under 30 minutes. It assumes production is already running ([DEPLOY.md](DEPLOY.md)).

| Step                                  | Who          | Time   |
| ------------------------------------- | ------------ | ------ |
| 1. Add the business's WhatsApp number | You          | 10 min |
| 2. Create the business                | You          | 1 min  |
| 3. Link the number                    | You          | 1 min  |
| 4. Invite the owner                   | You          | 1 min  |
| 5. Fill in the panel                  | The owner    | 15 min |
| 6. Send a test message                | You or owner | 2 min  |

## Run the scripts against production

The scripts read `apps/api/.env`. Keep the production values in a separate file, `apps/api/.env.production` (git ignores it):

```
DATABASE_URL=<Supabase session pooler URL>
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_SECRET_KEY=<secret key>
WEB_ORIGIN=https://recepcionista.saidr.dev
```

and load it for one command at a time. Variables already set in the shell win over `.env`:

```bash
(set -a; source apps/api/.env.production; pnpm tenant:create "Barbería Norte")
```

Every command below runs that way.

## 1. Add the business's WhatsApp number

In _WhatsApp Manager → Phone numbers_, add the business's number and verify it by SMS or call. The number must not be in use on the WhatsApp app, or the owner must delete that account first. Copy its **phone number ID**.

Meta reviews the display name. Messages work while it is pending, but under the number rather than the name.

## 2. Create the business

```bash
pnpm tenant:create "Barbería Norte" --time-zone America/Guayaquil
```

It prints the tenant id. `--time-zone` is any IANA name and defaults to `America/Guayaquil`.

## 3. Link the number

```bash
pnpm whatsapp:link <phone_number_id> --tenant <tenant id>
```

## 4. Invite the owner

```bash
pnpm panel:invite owner@barberianorte.com owner --tenant <tenant id>
```

Use `staff` instead of `owner` for an employee who should not change the settings. The owner signs in at `https://recepcionista.saidr.dev/login` with a link sent by email.

## 5. Fill in the panel

The bot only answers with what the business wrote here, so this step decides how good it is.

- **Negocio → Servicios:** each service with its duration and price.
- **Negocio → Horario:** opening hours per day.
- **Negocio → Días cerrados:** holidays and days off.
- **Negocio → Información:** address, parking, payment methods, anything customers ask.
- **Ajustes:** the bot's tone and welcome message.

## 6. Send a test message

From any phone, write to the business's number: ask for a price, then book an appointment. It shows up in the panel under _Citas_ and the conversation under _Conversaciones_.

## Known limit

Every number belongs to your one Meta business account and is sent with its single access token, so you add numbers for your customers. Businesses connecting their own WhatsApp accounts through Meta's Embedded Signup is not part of the MVP.
