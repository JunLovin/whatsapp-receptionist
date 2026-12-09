begin;

create extension if not exists pgtap with schema extensions;

select plan(18);

insert into public.tenants (id, name)
values
  ('cccccccc-0000-4000-8000-000000000000', 'Tenant C'),
  ('dddddddd-0000-4000-8000-000000000000', 'Tenant D');

insert into public.services (id, tenant_id, name, duration_minutes, price_cents)
values ('cccccccc-2222-4000-8000-000000000000', 'cccccccc-0000-4000-8000-000000000000', 'Checkup', 60, 1000);

insert into public.availability_rules (tenant_id, weekday, start_time, end_time)
values
  ('cccccccc-0000-4000-8000-000000000000', 1, '09:00', '11:00'),
  ('cccccccc-0000-4000-8000-000000000000', 1, '15:00', '16:00'),
  ('cccccccc-0000-4000-8000-000000000000', 6, '09:00', '10:00');

insert into public.availability_exceptions (tenant_id, starts_on, ends_on, reason)
values ('cccccccc-0000-4000-8000-000000000000', '2027-01-11', '2027-01-11', 'Holiday');

insert into public.contacts (id, tenant_id, phone)
values
  ('cccccccc-3333-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000000', '593990000001'),
  ('cccccccc-3333-4000-8000-000000000002', 'cccccccc-0000-4000-8000-000000000000', '593990000002');

insert into public.knowledge_items (tenant_id, title, content)
values
  ('cccccccc-0000-4000-8000-000000000000', 'Dirección y parqueadero', 'Tenemos parqueadero en el subsuelo.'),
  ('dddddddd-0000-4000-8000-000000000000', 'Dirección y parqueadero', 'Parqueadero de otro negocio.');

create function pg_temp.slots(p_date date)
returns setof time
language sql
as $$
  select local_start::time
  from private.available_slots(
    'cccccccc-0000-4000-8000-000000000000', 'cccccccc-2222-4000-8000-000000000000', p_date, p_date
  )
$$;

create function pg_temp.book(p_contact uuid, p_start timestamp)
returns uuid
language sql
as $$
  select private.book_appointment(
    'cccccccc-0000-4000-8000-000000000000', p_contact, 'cccccccc-2222-4000-8000-000000000000', p_start, 'bot'
  )
$$;

select results_eq(
  $$ select pg_temp.slots('2027-01-04') $$,
  $$ values ('09:00'::time), ('09:30'), ('10:00'), ('15:00') $$,
  'a split shift offers every slot that fits the service in both shifts'
);

select results_eq(
  $$ select pg_temp.slots('2027-01-09') $$,
  $$ values ('09:00'::time) $$,
  'saturday offers only its morning'
);

select is_empty($$ select pg_temp.slots('2027-01-05') $$, 'a day without rules is closed');

select is_empty($$ select pg_temp.slots('2027-01-11') $$, 'a holiday is closed');

select is_empty($$ select pg_temp.slots('2026-01-05') $$, 'past slots are not offered');

select is(
  (select starts_at from private.available_slots(
    'cccccccc-0000-4000-8000-000000000000', 'cccccccc-2222-4000-8000-000000000000', '2027-01-04', '2027-01-04'
  ) limit 1),
  '2027-01-04 09:00-05'::timestamptz,
  'slots are read in the tenant time zone'
);

select isnt(
  pg_temp.book('cccccccc-3333-4000-8000-000000000001', '2027-01-04 09:30'),
  null,
  'an offered slot can be booked'
);

select results_eq(
  $$ select pg_temp.slots('2027-01-04') $$,
  $$ values ('15:00'::time) $$,
  'a booking removes every slot it overlaps'
);

select throws_ok(
  $$ select pg_temp.book('cccccccc-3333-4000-8000-000000000002', '2027-01-04 09:00') $$,
  '23P01',
  null,
  'an overlapping booking is rejected'
);

select throws_ok(
  $$ select pg_temp.book('cccccccc-3333-4000-8000-000000000002', '2027-01-04 11:00') $$,
  '23P01',
  null,
  'a booking outside opening hours is rejected'
);

select throws_ok(
  $$ select pg_temp.book('cccccccc-3333-4000-8000-000000000002', '2027-01-04 15:15') $$,
  '23P01',
  null,
  'a booking off the slot grid is rejected'
);

select throws_ok(
  $$ select private.reschedule_appointment(
       'cccccccc-0000-4000-8000-000000000000',
       'cccccccc-3333-4000-8000-000000000002',
       (select id from public.appointments where contact_id = 'cccccccc-3333-4000-8000-000000000001'),
       '2027-01-04 15:00'
     ) $$,
  'P0002',
  null,
  'another contact cannot reschedule the appointment'
);

select lives_ok(
  $$ select private.reschedule_appointment(
       'cccccccc-0000-4000-8000-000000000000',
       'cccccccc-3333-4000-8000-000000000001',
       (select id from public.appointments where contact_id = 'cccccccc-3333-4000-8000-000000000001'),
       '2027-01-04 10:00'
     ) $$,
  'an appointment can move into a slot that overlaps its own current time'
);

select results_eq(
  $$ select pg_temp.slots('2027-01-04') $$,
  $$ values ('09:00'::time), ('15:00') $$,
  'the rescheduled appointment frees its old time and blocks its new one'
);

update public.appointments set status = 'cancelled'
where contact_id = 'cccccccc-3333-4000-8000-000000000001';

select results_eq(
  $$ select pg_temp.slots('2027-01-04') $$,
  $$ values ('09:00'::time), ('09:30'), ('10:00'), ('15:00') $$,
  'a cancelled appointment frees its slots'
);

select results_eq(
  $$ select title from private.search_knowledge('cccccccc-0000-4000-8000-000000000000', '¿Hay parqueo?') $$,
  $$ values ('Dirección y parqueadero') $$,
  'search matches word variants without accents, within the tenant only'
);

select is_empty(
  $$ select title from private.search_knowledge('cccccccc-0000-4000-8000-000000000000', 'de la') $$,
  'a query of only stop words matches nothing'
);

set local role authenticated;

select throws_ok(
  $$ select pg_temp.slots('2027-01-04') $$,
  '42501',
  null,
  'panel users cannot call the agent functions directly'
);

select * from finish();

rollback;
