begin;

create extension if not exists pgtap with schema extensions;

select plan(8);

insert into auth.users (id, email)
values
  ('aaaaaaaa-1111-4000-8000-000000000000', 'owner@tenant-a.test'),
  ('bbbbbbbb-1111-4000-8000-000000000000', 'owner@tenant-b.test');

insert into public.tenants (id, name)
values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'Tenant A'),
  ('bbbbbbbb-0000-4000-8000-000000000000', 'Tenant B');

insert into public.tenant_users (tenant_id, user_id, role)
values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-1111-4000-8000-000000000000', 'owner'),
  ('bbbbbbbb-0000-4000-8000-000000000000', 'bbbbbbbb-1111-4000-8000-000000000000', 'owner');

insert into public.services (id, tenant_id, name, duration_minutes, price_cents)
values ('aaaaaaaa-2222-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-000000000000', 'Limpieza', 30, 2500);

insert into public.contacts (id, tenant_id, phone, created_at)
values
  ('aaaaaaaa-4444-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000000', '593990000001', '2026-11-01'),
  ('aaaaaaaa-4444-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000000', '593990000002', '2026-11-01'),
  ('aaaaaaaa-4444-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000000', 'demo:old', now() - interval '3 days'),
  ('aaaaaaaa-4444-4000-8000-000000000004', 'aaaaaaaa-0000-4000-8000-000000000000', 'demo:recent', now() - interval '3 days');

insert into public.conversations (id, tenant_id, contact_id, status, last_activity_at)
values
  ('aaaaaaaa-5555-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-4444-4000-8000-000000000001', 'bot', '2026-11-10 15:01'),
  ('aaaaaaaa-5555-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-4444-4000-8000-000000000002', 'human', '2026-11-12 15:05'),
  ('aaaaaaaa-5555-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-4444-4000-8000-000000000003', 'bot', now() - interval '2 days'),
  ('aaaaaaaa-5555-4000-8000-000000000004', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-4444-4000-8000-000000000004', 'bot', now() - interval '1 hour');

insert into public.messages (tenant_id, conversation_id, author, body, category, cost_usd, ai_cost_usd, created_at)
values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-5555-4000-8000-000000000001', 'contact', 'Hola', null, null, null, '2026-11-10 15:00:00'),
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-5555-4000-8000-000000000001', 'bot', 'Hola', 'service', 0.004, 0.002, '2026-11-10 15:00:10'),
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-5555-4000-8000-000000000002', 'contact', 'Quiero hablar', null, null, null, '2026-11-12 15:00:00'),
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-5555-4000-8000-000000000002', 'bot', 'Te paso', 'service', 0.004, 0.003, '2026-11-12 15:00:20'),
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-5555-4000-8000-000000000002', 'human', 'Hola, soy Ana', 'service', 0.004, null, '2026-11-12 15:05:00'),
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-5555-4000-8000-000000000001', 'contact', 'Diciembre', null, null, null, '2026-12-02 10:00:00'),
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-5555-4000-8000-000000000001', 'bot', 'Recordatorio', 'utility', 0.0113, null, '2026-12-03 10:00:00');

insert into public.handoffs (tenant_id, conversation_id, reason)
values ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-5555-4000-8000-000000000002', 'Pidió una persona');

insert into public.appointments (id, tenant_id, contact_id, service_id, starts_at, ends_at, created_by, created_at, reminder_sent_at)
values
  ('aaaaaaaa-6666-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-4444-4000-8000-000000000001', 'aaaaaaaa-2222-4000-8000-000000000000', '2026-11-20 15:00', '2026-11-20 15:30', 'bot', '2026-11-10 15:00:05', now()),
  ('aaaaaaaa-6666-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-4444-4000-8000-000000000002', 'aaaaaaaa-2222-4000-8000-000000000000', '2026-11-21 15:00', '2026-11-21 15:30', 'human', '2026-11-12 16:00', null),
  ('aaaaaaaa-6666-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-4444-4000-8000-000000000003', 'aaaaaaaa-2222-4000-8000-000000000000', '2026-11-22 15:00', '2026-11-22 15:30', 'bot', now() - interval '2 days', null);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-1111-4000-8000-000000000000", "role": "authenticated"}', true);

select results_eq(
  $$ select conversations, resolved_by_bot, bot_appointments, avg_response_seconds, messages_sent, meta_cost_usd, ai_cost_usd
     from public.panel_metrics('aaaaaaaa-0000-4000-8000-000000000000', '2026-11-15') $$,
  $$ values (2, 1, 1, 15.0::numeric, 3, 0.012::numeric, 0.005::numeric) $$,
  'metrics count the month in the tenant''s time zone'
);

select results_eq(
  $$ select conversations, messages_sent, avg_response_seconds
     from public.panel_metrics('aaaaaaaa-0000-4000-8000-000000000000', '2026-12-01') $$,
  $$ values (1, 1, null::numeric) $$,
  'a reminder is sent but is not a reply'
);

update public.appointments set starts_at = '2026-11-20 16:00', ends_at = '2026-11-20 16:30'
where id = 'aaaaaaaa-6666-4000-8000-000000000001';

select set_config('request.jwt.claims', '{"sub": "bbbbbbbb-1111-4000-8000-000000000000", "role": "authenticated"}', true);

select results_eq(
  $$ select conversations, messages_sent, meta_cost_usd
     from public.panel_metrics('aaaaaaaa-0000-4000-8000-000000000000', '2026-11-15') $$,
  $$ values (0, 0, 0::numeric) $$,
  'another tenant sees no metrics'
);

reset role;

select is(
  (select reminder_sent_at from public.appointments where id = 'aaaaaaaa-6666-4000-8000-000000000001'),
  null,
  'moving an appointment clears its reminder'
);

update public.appointments set status = 'cancelled', reminder_sent_at = now()
where id = 'aaaaaaaa-6666-4000-8000-000000000001';

select isnt(
  (select reminder_sent_at from public.appointments where id = 'aaaaaaaa-6666-4000-8000-000000000001'),
  null,
  'other updates keep the reminder'
);

select is(private.clean_demo('aaaaaaaa-0000-4000-8000-000000000000'), 1, 'one stale demo visitor is deleted');

select is_empty(
  $$ select 1 from public.appointments where id = 'aaaaaaaa-6666-4000-8000-000000000003' $$,
  'the stale visitor''s appointment is deleted with it'
);

select results_eq(
  $$ select phone from public.contacts where tenant_id = 'aaaaaaaa-0000-4000-8000-000000000000' order by phone $$,
  $$ values ('593990000001'), ('593990000002'), ('demo:recent') $$,
  'recent demo visitors and WhatsApp customers stay'
);

select * from finish();

rollback;
