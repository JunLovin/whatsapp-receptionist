-- Reminders: a failed send is released for the next pass, up to three attempts.
alter table public.appointments
  add column reminder_attempts smallint not null default 0 check (reminder_attempts between 0 and 3);

create or replace function private.reset_reminder()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.reminder_sent_at := null;
  new.reminder_attempts := 0;
  return new;
end
$$;

-- Bot replies that WhatsApp did not accept.
alter table public.messages add column delivery_failed_at timestamptz;

-- Minimum notice before a bookable slot.
alter table public.tenants
  add column min_notice_minutes integer not null default 60
  check (min_notice_minutes between 0 and 10080);

grant update (min_notice_minutes) on public.tenants to authenticated;

create or replace function private.available_slots(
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
    and slot.starts_at >= now() + make_interval(mins => tenant.min_notice_minutes)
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

-- Undelivered replies count only for the AI cost they spent.
create or replace function public.panel_metrics(p_tenant_id uuid, p_month date)
returns table (
  conversations integer,
  resolved_by_bot integer,
  bot_appointments integer,
  avg_response_seconds numeric,
  messages_sent integer,
  meta_cost_usd numeric,
  ai_cost_usd numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  with bounds as (
    select
      date_trunc('month', p_month::timestamp) at time zone tenant.time_zone as from_at,
      (date_trunc('month', p_month::timestamp) + interval '1 month') at time zone tenant.time_zone as to_at
    from public.tenants as tenant
    where tenant.id = p_tenant_id
  ),
  all_month_messages as (
    select message.*
    from public.messages as message, bounds
    where message.tenant_id = p_tenant_id
      and message.created_at >= bounds.from_at
      and message.created_at < bounds.to_at
  ),
  month_messages as (
    select
      message.conversation_id,
      message.author,
      message.category,
      message.created_at,
      message.cost_usd,
      lag(message.author) over w as previous_author,
      lag(message.created_at) over w as previous_at
    from all_month_messages as message
    where message.delivery_failed_at is null
    window w as (partition by message.conversation_id order by message.created_at)
  ),
  month_conversations as (
    select conversation_id, bool_or(author = 'human') as had_human
    from month_messages
    group by conversation_id
  )
  select
    (select count(*)::int from month_conversations),
    (
      select count(*)::int from month_conversations
      where not had_human
        and not exists (
          select 1 from public.handoffs as handoff
          where handoff.conversation_id = month_conversations.conversation_id
        )
    ),
    (
      select count(*)::int from public.appointments as appointment, bounds
      where appointment.tenant_id = p_tenant_id
        and appointment.created_by = 'bot'
        and appointment.created_at >= bounds.from_at
        and appointment.created_at < bounds.to_at
    ),
    (
      select round(avg(extract(epoch from created_at - previous_at)), 1)
      from month_messages
      where author <> 'contact'
        and previous_author = 'contact'
        and coalesce(category, 'service') = 'service'
    ),
    (select count(*)::int from month_messages where author <> 'contact'),
    (select coalesce(sum(cost_usd), 0) from month_messages),
    (select coalesce(sum(ai_cost_usd), 0) from all_month_messages)
$$;
