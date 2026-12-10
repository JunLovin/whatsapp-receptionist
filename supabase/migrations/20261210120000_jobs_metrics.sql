alter table public.messages
  add column ai_cost_usd numeric(10, 6) check (ai_cost_usd >= 0);

alter table public.appointments add column reminder_sent_at timestamptz;

create function private.reset_reminder()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.reminder_sent_at := null;
  return new;
end
$$;

create trigger appointments_reset_reminder
  before update of starts_at on public.appointments
  for each row
  when (new.starts_at is distinct from old.starts_at)
  execute function private.reset_reminder();

create function private.clean_demo(p_tenant_id uuid)
returns integer
language sql
set search_path = ''
as $$
  with deleted as (
    delete from public.contacts as contact
    where contact.tenant_id = p_tenant_id
      and contact.phone like 'demo:%'
      and contact.created_at < now() - interval '24 hours'
      and not exists (
        select 1 from public.conversations as conversation
        where conversation.contact_id = contact.id
          and conversation.last_activity_at > now() - interval '24 hours'
      )
    returning 1
  )
  select count(*)::int from deleted
$$;

revoke execute on function private.reset_reminder(), private.clean_demo(uuid)
  from public, anon, authenticated;

create function public.panel_metrics(p_tenant_id uuid, p_month date)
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
  month_messages as (
    select
      message.conversation_id,
      message.author,
      message.category,
      message.created_at,
      message.cost_usd,
      message.ai_cost_usd,
      lag(message.author) over w as previous_author,
      lag(message.created_at) over w as previous_at
    from public.messages as message, bounds
    where message.tenant_id = p_tenant_id
      and message.created_at >= bounds.from_at
      and message.created_at < bounds.to_at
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
    (select coalesce(sum(ai_cost_usd), 0) from month_messages)
$$;

revoke execute on function public.panel_metrics(uuid, date) from public, anon;
grant execute on function public.panel_metrics(uuid, date) to authenticated;
