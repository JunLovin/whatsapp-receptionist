begin;

create extension if not exists pgtap with schema extensions;

select plan(11);

insert into public.tenants (id, name)
values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'Tenant A'),
  ('bbbbbbbb-0000-4000-8000-000000000000', 'Tenant B');

insert into public.services (id, tenant_id, name, duration_minutes, price_cents)
values
  ('aaaaaaaa-2222-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-000000000000', 'Cleaning', 30, 1000),
  ('bbbbbbbb-2222-4000-8000-000000000000', 'bbbbbbbb-0000-4000-8000-000000000000', 'Cleaning', 30, 1000);

insert into public.contacts (id, tenant_id, phone)
values
  ('aaaaaaaa-3333-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-000000000000', '593990000001'),
  ('bbbbbbbb-3333-4000-8000-000000000000', 'bbbbbbbb-0000-4000-8000-000000000000', '593990000001');

insert into public.conversations (id, tenant_id, contact_id)
values ('aaaaaaaa-4444-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-3333-4000-8000-000000000000');

insert into public.messages (tenant_id, conversation_id, author, body, wa_message_id)
values ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-4444-4000-8000-000000000000', 'contact', 'Hola', 'wamid.1');

insert into public.handoffs (tenant_id, conversation_id, reason)
values ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-4444-4000-8000-000000000000', 'Asked for a human');

insert into public.appointments (id, tenant_id, contact_id, service_id, starts_at, ends_at, created_by)
values (
  'aaaaaaaa-5555-4000-8000-000000000000',
  'aaaaaaaa-0000-4000-8000-000000000000',
  'aaaaaaaa-3333-4000-8000-000000000000',
  'aaaaaaaa-2222-4000-8000-000000000000',
  '2027-01-04 10:00-05',
  '2027-01-04 10:30-05',
  'bot'
);

select throws_ok(
  $$ insert into public.appointments (tenant_id, contact_id, service_id, starts_at, ends_at, created_by)
     values ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-3333-4000-8000-000000000000',
             'aaaaaaaa-2222-4000-8000-000000000000', '2027-01-04 10:15-05', '2027-01-04 10:45-05', 'bot') $$,
  '23P01',
  null,
  'an overlapping appointment is rejected'
);

select lives_ok(
  $$ insert into public.appointments (tenant_id, contact_id, service_id, starts_at, ends_at, created_by)
     values ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-3333-4000-8000-000000000000',
             'aaaaaaaa-2222-4000-8000-000000000000', '2027-01-04 10:30-05', '2027-01-04 11:00-05', 'bot') $$,
  'a back-to-back appointment is accepted'
);

select lives_ok(
  $$ insert into public.appointments (tenant_id, contact_id, service_id, starts_at, ends_at, created_by)
     values ('bbbbbbbb-0000-4000-8000-000000000000', 'bbbbbbbb-3333-4000-8000-000000000000',
             'bbbbbbbb-2222-4000-8000-000000000000', '2027-01-04 10:00-05', '2027-01-04 10:30-05', 'bot') $$,
  'another tenant can book the same time'
);

update public.appointments set status = 'cancelled' where id = 'aaaaaaaa-5555-4000-8000-000000000000';

select lives_ok(
  $$ insert into public.appointments (tenant_id, contact_id, service_id, starts_at, ends_at, created_by)
     values ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-3333-4000-8000-000000000000',
             'aaaaaaaa-2222-4000-8000-000000000000', '2027-01-04 10:00-05', '2027-01-04 10:30-05', 'human') $$,
  'a cancelled appointment frees its time slot'
);

select throws_ok(
  $$ insert into public.messages (tenant_id, conversation_id, author, body, wa_message_id)
     values ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-4444-4000-8000-000000000000',
             'contact', 'Hola', 'wamid.1') $$,
  '23505',
  null,
  'a WhatsApp message cannot be stored twice'
);

select throws_ok(
  $$ insert into public.conversations (tenant_id, contact_id)
     values ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-3333-4000-8000-000000000000') $$,
  '23505',
  null,
  'a contact cannot have two open conversations'
);

update public.conversations set status = 'closed' where id = 'aaaaaaaa-4444-4000-8000-000000000000';

select lives_ok(
  $$ insert into public.conversations (tenant_id, contact_id)
     values ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-3333-4000-8000-000000000000') $$,
  'a contact can start a new conversation once the previous one is closed'
);

select throws_ok(
  $$ insert into public.conversations (tenant_id, contact_id)
     values ('aaaaaaaa-0000-4000-8000-000000000000', 'bbbbbbbb-3333-4000-8000-000000000000') $$,
  '23503',
  null,
  'a conversation cannot reference another tenant''s contact'
);

select throws_ok(
  $$ insert into public.appointments (tenant_id, contact_id, service_id, starts_at, ends_at, created_by)
     values ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-3333-4000-8000-000000000000',
             'bbbbbbbb-2222-4000-8000-000000000000', '2027-01-05 10:00-05', '2027-01-05 10:30-05', 'bot') $$,
  '23503',
  null,
  'an appointment cannot reference another tenant''s service'
);

delete from public.contacts where id = 'aaaaaaaa-3333-4000-8000-000000000000';

select is_empty(
  $$
    select 'conversations' from public.conversations where contact_id = 'aaaaaaaa-3333-4000-8000-000000000000'
    union all select 'messages' from public.messages where conversation_id = 'aaaaaaaa-4444-4000-8000-000000000000'
    union all select 'handoffs' from public.handoffs where conversation_id = 'aaaaaaaa-4444-4000-8000-000000000000'
    union all select 'appointments' from public.appointments where contact_id = 'aaaaaaaa-3333-4000-8000-000000000000'
  $$,
  'deleting a contact erases all of their data'
);

select results_eq(
  $$
    select t.name, count(s.id)
    from public.tenants t
    join public.services s on s.tenant_id = t.id
    where t.id = '00000000-0000-4000-8000-000000000001'
    group by t.name
  $$,
  $$ values ('Clínica Dental Sonríe', 6::bigint) $$,
  'the demo clinic is seeded with its services'
);

select * from finish();

rollback;
