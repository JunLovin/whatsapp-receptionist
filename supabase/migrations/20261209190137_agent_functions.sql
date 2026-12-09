create extension if not exists unaccent with schema extensions;

create function private.normalize_search_text(value text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select extensions.unaccent('extensions.unaccent'::regdictionary, value)
$$;

alter table public.knowledge_items
  add column search tsvector generated always as (
    setweight(to_tsvector('spanish', private.normalize_search_text(title)), 'A')
    || setweight(to_tsvector('spanish', private.normalize_search_text(content)), 'B')
  ) stored;

create index knowledge_items_search_idx on public.knowledge_items using gin (search);

create function private.search_knowledge(p_tenant_id uuid, p_query text, p_limit integer default 5)
returns table (title text, content text)
language sql
stable
set search_path = ''
as $$
  with query as (
    select nullif(
      replace(
        regexp_replace(
          plainto_tsquery('spanish', private.normalize_search_text(p_query))::text,
          '''([^'']+)''',
          '''\1'':*',
          'g'
        ),
        ' & ',
        ' | '
      ),
      ''
    )::tsquery as value
  )
  select item.title, item.content
  from public.knowledge_items as item, query
  where item.tenant_id = p_tenant_id and item.search @@ query.value
  order by ts_rank(item.search, query.value) desc
  limit p_limit
$$;

create function private.available_slots(
  p_tenant_id uuid,
  p_service_id uuid,
  p_from date,
  p_to date,
  p_ignore_appointment_id uuid default null
)
returns table (starts_at timestamptz, ends_at timestamptz, local_start timestamp)
language sql
stable
set search_path = ''
as $$
  select slot.starts_at, slot.ends_at, local_start
  from public.tenants as tenant
  join public.services as service
    on service.tenant_id = tenant.id and service.id = p_service_id and service.active
  cross join generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') as day
  join public.availability_rules as rule
    on rule.tenant_id = tenant.id and rule.weekday = extract(dow from day)
  cross join lateral generate_series(
    day + rule.start_time,
    day + rule.end_time - make_interval(mins => service.duration_minutes),
    interval '30 minutes'
  ) as local_start
  cross join lateral (
    select
      local_start at time zone tenant.time_zone as starts_at,
      (local_start + make_interval(mins => service.duration_minutes)) at time zone tenant.time_zone as ends_at
  ) as slot
  where tenant.id = p_tenant_id
    and slot.starts_at > now()
    and not exists (
      select 1
      from public.availability_exceptions as closed
      where closed.tenant_id = tenant.id and day::date between closed.starts_on and closed.ends_on
    )
    and not exists (
      select 1
      from public.appointments as booked
      where booked.tenant_id = tenant.id
        and booked.status = 'booked'
        and booked.id is distinct from p_ignore_appointment_id
        and tstzrange(booked.starts_at, booked.ends_at) && tstzrange(slot.starts_at, slot.ends_at)
    )
  order by slot.starts_at
$$;

create function private.book_appointment(
  p_tenant_id uuid,
  p_contact_id uuid,
  p_service_id uuid,
  p_local_start timestamp,
  p_created_by public.appointment_creator
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_slot record;
  v_id uuid;
begin
  select slot.starts_at, slot.ends_at into v_slot
  from private.available_slots(p_tenant_id, p_service_id, p_local_start::date, p_local_start::date) as slot
  where slot.local_start = p_local_start;

  if not found then
    raise exception 'slot % is not available', p_local_start using errcode = 'exclusion_violation';
  end if;

  insert into public.appointments (tenant_id, contact_id, service_id, starts_at, ends_at, created_by)
  values (p_tenant_id, p_contact_id, p_service_id, v_slot.starts_at, v_slot.ends_at, p_created_by)
  returning id into v_id;

  return v_id;
end
$$;

create function private.reschedule_appointment(
  p_tenant_id uuid,
  p_contact_id uuid,
  p_appointment_id uuid,
  p_local_start timestamp
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_service_id uuid;
  v_slot record;
begin
  select appointment.service_id into v_service_id
  from public.appointments as appointment
  where appointment.id = p_appointment_id
    and appointment.tenant_id = p_tenant_id
    and appointment.contact_id = p_contact_id
    and appointment.status = 'booked'
    and appointment.starts_at > now()
  for update;

  if not found then
    raise exception 'appointment % not found', p_appointment_id using errcode = 'no_data_found';
  end if;

  select slot.starts_at, slot.ends_at into v_slot
  from private.available_slots(
    p_tenant_id, v_service_id, p_local_start::date, p_local_start::date, p_appointment_id
  ) as slot
  where slot.local_start = p_local_start;

  if not found then
    raise exception 'slot % is not available', p_local_start using errcode = 'exclusion_violation';
  end if;

  update public.appointments
  set starts_at = v_slot.starts_at, ends_at = v_slot.ends_at
  where id = p_appointment_id;
end
$$;

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.member_tenant_ids(), private.normalize_search_text(text)
  to authenticated;
