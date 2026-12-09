begin;

create extension if not exists pgtap with schema extensions;

select plan(6);

insert into auth.users (id, email)
values
  ('aaaaaaaa-1111-4000-8000-000000000000', 'owner@tenant-a.test'),
  ('aaaaaaaa-3333-4000-8000-000000000000', 'staff@tenant-a.test');

insert into public.tenants (id, name)
values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'Tenant A'),
  ('bbbbbbbb-0000-4000-8000-000000000000', 'Tenant B');

insert into public.tenant_users (tenant_id, user_id, role)
values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-1111-4000-8000-000000000000', 'owner'),
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-3333-4000-8000-000000000000', 'staff');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-1111-4000-8000-000000000000", "role": "authenticated"}', true);

update public.tenants
set name = 'Clínica A', personality_prompt = 'Cercano', welcome_message = '¡Hola!'
where id = 'aaaaaaaa-0000-4000-8000-000000000000';

select results_eq(
  $$ select name, welcome_message from public.tenants where id = 'aaaaaaaa-0000-4000-8000-000000000000' $$,
  $$ values ('Clínica A', '¡Hola!') $$,
  'an owner can edit the settings of their tenant'
);

select throws_ok(
  $$ update public.tenants set ai_model = 'other' where id = 'aaaaaaaa-0000-4000-8000-000000000000' $$,
  '42501',
  null,
  'an owner cannot change the model'
);

select throws_ok(
  $$ update public.tenants set active = false where id = 'aaaaaaaa-0000-4000-8000-000000000000' $$,
  '42501',
  null,
  'an owner cannot deactivate the tenant'
);

update public.tenants set name = 'Hijacked' where id = 'bbbbbbbb-0000-4000-8000-000000000000';

select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-3333-4000-8000-000000000000", "role": "authenticated"}', true);

update public.tenants set name = 'Staff edit' where id = 'aaaaaaaa-0000-4000-8000-000000000000';

reset role;

select results_eq(
  $$ select name from public.tenants where id = 'bbbbbbbb-0000-4000-8000-000000000000' $$,
  $$ values ('Tenant B') $$,
  'an owner cannot edit another tenant'
);

select results_eq(
  $$ select name from public.tenants where id = 'aaaaaaaa-0000-4000-8000-000000000000' $$,
  $$ values ('Clínica A') $$,
  'staff cannot edit the settings'
);

select ok(
  (select count(*) = 2 from pg_publication_tables
   where pubname = 'supabase_realtime' and tablename in ('conversations', 'messages')),
  'conversations and messages are streamed to the panel'
);

select * from finish();

rollback;
