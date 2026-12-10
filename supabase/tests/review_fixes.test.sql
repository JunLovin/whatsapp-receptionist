begin;

create extension if not exists pgtap with schema extensions;

select plan(6);

insert into public.tenants (id, name, time_zone)
values ('cccccccc-0000-4000-8000-000000000000', 'Tenant C', 'UTC');

insert into public.services (id, tenant_id, name, duration_minutes, price_cents)
values ('cccccccc-2222-4000-8000-000000000000', 'cccccccc-0000-4000-8000-000000000000', 'Corte', 30, 1000);

insert into public.availability_rules (tenant_id, weekday, start_time, end_time)
select 'cccccccc-0000-4000-8000-000000000000', weekday, '00:00', '23:59'
from generate_series(0, 6) as weekday;

select ok(
  (select min(starts_at) from private.available_slots(
    'cccccccc-0000-4000-8000-000000000000', 'cccccccc-2222-4000-8000-000000000000',
    current_date, current_date + 1
  )) between now() + interval '60 minutes' and now() + interval '90 minutes',
  'slots start at least 60 minutes from now by default'
);

update public.tenants set min_notice_minutes = 240 where id = 'cccccccc-0000-4000-8000-000000000000';

select ok(
  (select min(starts_at) from private.available_slots(
    'cccccccc-0000-4000-8000-000000000000', 'cccccccc-2222-4000-8000-000000000000',
    current_date, current_date + 1
  )) >= now() + interval '240 minutes',
  'slots respect the tenant''s minimum notice'
);

select throws_ok(
  $$update public.tenants set min_notice_minutes = -5 where id = 'cccccccc-0000-4000-8000-000000000000'$$,
  '23514',
  null,
  'the minimum notice cannot be negative'
);

insert into public.contacts (id, tenant_id, phone)
values ('cccccccc-4444-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000000', '593990000301');

insert into public.conversations (id, tenant_id, contact_id)
values ('cccccccc-5555-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000000', 'cccccccc-4444-4000-8000-000000000001');

insert into public.messages (tenant_id, conversation_id, author, body, category, cost_usd, ai_cost_usd, delivery_failed_at, created_at)
values
  ('cccccccc-0000-4000-8000-000000000000', 'cccccccc-5555-4000-8000-000000000001', 'contact', 'Hola', null, null, null, null, '2026-11-10 15:00:00'),
  ('cccccccc-0000-4000-8000-000000000000', 'cccccccc-5555-4000-8000-000000000001', 'bot', 'Hola', 'service', null, 0.002, '2026-11-10 15:00:05', '2026-11-10 15:00:05'),
  ('cccccccc-0000-4000-8000-000000000000', 'cccccccc-5555-4000-8000-000000000001', 'contact', '¿Hola?', null, null, null, null, '2026-11-10 15:01:00'),
  ('cccccccc-0000-4000-8000-000000000000', 'cccccccc-5555-4000-8000-000000000001', 'bot', 'Perdón, aquí estoy', 'service', 0.0113, 0.003, null, '2026-11-10 15:01:20');

select results_eq(
  $$select messages_sent, avg_response_seconds, meta_cost_usd, ai_cost_usd
    from public.panel_metrics('cccccccc-0000-4000-8000-000000000000', '2026-11-01')$$,
  $$values (1, 20.0::numeric, 0.0113::numeric, 0.005::numeric)$$,
  'an undelivered reply counts only for its AI cost'
);

select is(
  (select count(*)::int from public.messages
   where conversation_id = 'cccccccc-5555-4000-8000-000000000001' and delivery_failed_at is not null),
  1,
  'the undelivered reply is still stored'
);

insert into auth.users (id, email)
values ('cccccccc-1111-4000-8000-000000000000', 'owner@tenant-c.test');
insert into public.tenant_users (tenant_id, user_id, role)
values ('cccccccc-0000-4000-8000-000000000000', 'cccccccc-1111-4000-8000-000000000000', 'owner');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "cccccccc-1111-4000-8000-000000000000", "role": "authenticated"}', true);

update public.tenants set min_notice_minutes = 30 where id = 'cccccccc-0000-4000-8000-000000000000';

select is(
  (select min_notice_minutes from public.tenants where id = 'cccccccc-0000-4000-8000-000000000000'),
  30,
  'the owner can change the minimum notice from the panel'
);

select * from finish();
rollback;
