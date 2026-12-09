begin;

create extension if not exists pgtap with schema extensions;

select plan(7);

select is_empty(
  $$
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
  $$,
  'every public table has row level security enabled'
);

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

insert into public.knowledge_items (tenant_id, title, content)
values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'Hours', 'A'),
  ('bbbbbbbb-0000-4000-8000-000000000000', 'Hours', 'B');

insert into public.services (id, tenant_id, name, duration_minutes, price_cents)
values
  ('aaaaaaaa-2222-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-000000000000', 'Cleaning', 30, 1000),
  ('bbbbbbbb-2222-4000-8000-000000000000', 'bbbbbbbb-0000-4000-8000-000000000000', 'Cleaning', 30, 1000);

insert into public.availability_rules (tenant_id, weekday, start_time, end_time)
values
  ('aaaaaaaa-0000-4000-8000-000000000000', 1, '09:00', '13:00'),
  ('bbbbbbbb-0000-4000-8000-000000000000', 1, '09:00', '13:00');

insert into public.availability_exceptions (tenant_id, starts_on, ends_on)
values
  ('aaaaaaaa-0000-4000-8000-000000000000', '2027-01-01', '2027-01-01'),
  ('bbbbbbbb-0000-4000-8000-000000000000', '2027-01-01', '2027-01-01');

insert into public.contacts (id, tenant_id, phone)
values
  ('aaaaaaaa-3333-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-000000000000', '593990000001'),
  ('bbbbbbbb-3333-4000-8000-000000000000', 'bbbbbbbb-0000-4000-8000-000000000000', '593990000001');

insert into public.conversations (id, tenant_id, contact_id)
values
  ('aaaaaaaa-4444-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-3333-4000-8000-000000000000'),
  ('bbbbbbbb-4444-4000-8000-000000000000', 'bbbbbbbb-0000-4000-8000-000000000000', 'bbbbbbbb-3333-4000-8000-000000000000');

insert into public.messages (tenant_id, conversation_id, author, body)
values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-4444-4000-8000-000000000000', 'contact', 'Hola'),
  ('bbbbbbbb-0000-4000-8000-000000000000', 'bbbbbbbb-4444-4000-8000-000000000000', 'contact', 'Hola');

insert into public.appointments (tenant_id, contact_id, service_id, starts_at, ends_at, created_by)
values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-3333-4000-8000-000000000000', 'aaaaaaaa-2222-4000-8000-000000000000', '2027-01-04 10:00-05', '2027-01-04 10:30-05', 'bot'),
  ('bbbbbbbb-0000-4000-8000-000000000000', 'bbbbbbbb-3333-4000-8000-000000000000', 'bbbbbbbb-2222-4000-8000-000000000000', '2027-01-04 10:00-05', '2027-01-04 10:30-05', 'bot');

insert into public.handoffs (tenant_id, conversation_id, reason)
values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-4444-4000-8000-000000000000', 'Asked for a human'),
  ('bbbbbbbb-0000-4000-8000-000000000000', 'bbbbbbbb-4444-4000-8000-000000000000', 'Asked for a human');

create schema rls_test;

create view rls_test.visible_rows with (security_invoker = true) as
  select 'tenants' as table_name, id as tenant_id from public.tenants
  union all select 'tenant_users', tenant_id from public.tenant_users
  union all select 'knowledge_items', tenant_id from public.knowledge_items
  union all select 'services', tenant_id from public.services
  union all select 'availability_rules', tenant_id from public.availability_rules
  union all select 'availability_exceptions', tenant_id from public.availability_exceptions
  union all select 'contacts', tenant_id from public.contacts
  union all select 'conversations', tenant_id from public.conversations
  union all select 'messages', tenant_id from public.messages
  union all select 'appointments', tenant_id from public.appointments
  union all select 'handoffs', tenant_id from public.handoffs;

grant usage on schema rls_test to authenticated, anon;
grant select on rls_test.visible_rows to authenticated, anon;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-1111-4000-8000-000000000000", "role": "authenticated"}', true);

select set_eq(
  $$ select table_name from rls_test.visible_rows where tenant_id = 'aaaaaaaa-0000-4000-8000-000000000000' $$,
  array[
    'tenants', 'tenant_users', 'knowledge_items', 'services', 'availability_rules',
    'availability_exceptions', 'contacts', 'conversations', 'messages', 'appointments', 'handoffs'
  ],
  'a member sees their own tenant''s rows in every table'
);

select is_empty(
  $$ select table_name from rls_test.visible_rows where tenant_id <> 'aaaaaaaa-0000-4000-8000-000000000000' $$,
  'a member sees no rows from another tenant'
);

select throws_ok(
  $$ insert into public.knowledge_items (tenant_id, title, content)
     values ('bbbbbbbb-0000-4000-8000-000000000000', 'Injected', 'x') $$,
  '42501',
  null,
  'a member cannot insert rows into another tenant'
);

select throws_ok(
  $$ insert into public.tenant_users (tenant_id, user_id)
     values ('bbbbbbbb-0000-4000-8000-000000000000', 'aaaaaaaa-1111-4000-8000-000000000000') $$,
  '42501',
  null,
  'a user cannot add themselves to another tenant'
);

update public.appointments set status = 'cancelled' where tenant_id = 'bbbbbbbb-0000-4000-8000-000000000000';
delete from public.contacts where tenant_id = 'bbbbbbbb-0000-4000-8000-000000000000';

reset role;

select results_eq(
  $$
    select
      (select count(*) from rls_test.visible_rows where tenant_id = 'bbbbbbbb-0000-4000-8000-000000000000'),
      (select status from public.appointments where tenant_id = 'bbbbbbbb-0000-4000-8000-000000000000')
  $$,
  $$ values (11::bigint, 'booked'::public.appointment_status) $$,
  'a member cannot update or delete another tenant''s rows'
);

set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);

select is_empty(
  $$ select table_name from rls_test.visible_rows $$,
  'an anonymous user sees nothing'
);

select * from finish();

rollback;
