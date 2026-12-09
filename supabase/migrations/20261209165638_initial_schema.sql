create extension if not exists btree_gist with schema extensions;

create type public.tenant_role as enum ('owner', 'staff');
create type public.conversation_status as enum ('bot', 'human', 'closed');
create type public.message_author as enum ('contact', 'bot', 'human');
create type public.message_category as enum ('service', 'utility', 'marketing', 'authentication');
create type public.appointment_status as enum ('booked', 'cancelled', 'completed', 'no_show');
create type public.appointment_creator as enum ('bot', 'human');

create table public.tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  time_zone text not null default 'America/Guayaquil',
  whatsapp_phone_number_id text unique,
  ai_model text not null default 'claude-haiku-5-5',
  personality_prompt text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.tenant_users (
  tenant_id uuid not null references public.tenants on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role public.tenant_role not null default 'staff',
  created_at timestamptz not null default now(),
  primary key (tenant_id, user_id)
);

create index tenant_users_user_id_idx on public.tenant_users (user_id);

create table public.knowledge_items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants on delete cascade,
  title text not null,
  content text not null,
  created_at timestamptz not null default now()
);

create table public.services (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants on delete cascade,
  name text not null,
  duration_minutes integer not null check (duration_minutes > 0),
  price_cents integer not null check (price_cents >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (tenant_id, name),
  unique (tenant_id, id)
);

create table public.availability_rules (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  start_time time not null,
  end_time time not null,
  check (start_time < end_time)
);

create table public.availability_exceptions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants on delete cascade,
  starts_on date not null,
  ends_on date not null,
  reason text not null default '',
  check (starts_on <= ends_on)
);

create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants on delete cascade,
  phone text not null,
  name text,
  consent_given_at timestamptz,
  created_at timestamptz not null default now(),
  unique (tenant_id, phone),
  unique (tenant_id, id)
);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants on delete cascade,
  contact_id uuid not null,
  status public.conversation_status not null default 'bot',
  last_activity_at timestamptz not null default now(),
  window_expires_at timestamptz,
  created_at timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, contact_id) references public.contacts (tenant_id, id) on delete cascade
);

create unique index conversations_one_open_per_contact_idx
  on public.conversations (contact_id)
  where status <> 'closed';

create index conversations_tenant_activity_idx
  on public.conversations (tenant_id, last_activity_at desc);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants on delete cascade,
  conversation_id uuid not null,
  author public.message_author not null,
  body text not null,
  wa_message_id text unique,
  category public.message_category,
  cost_usd numeric(10, 6) check (cost_usd >= 0),
  input_tokens integer check (input_tokens >= 0),
  output_tokens integer check (output_tokens >= 0),
  created_at timestamptz not null default now(),
  foreign key (tenant_id, conversation_id)
    references public.conversations (tenant_id, id) on delete cascade
);

create index messages_conversation_created_idx on public.messages (conversation_id, created_at);

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants on delete cascade,
  contact_id uuid not null,
  service_id uuid not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status public.appointment_status not null default 'booked',
  created_by public.appointment_creator not null,
  created_at timestamptz not null default now(),
  check (starts_at < ends_at),
  foreign key (tenant_id, contact_id) references public.contacts (tenant_id, id) on delete cascade,
  foreign key (tenant_id, service_id) references public.services (tenant_id, id),
  constraint appointments_no_overlap exclude using gist (
    tenant_id with =,
    tstzrange(starts_at, ends_at) with &&
  ) where (status = 'booked')
);

create table public.handoffs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants on delete cascade,
  conversation_id uuid not null,
  reason text not null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  foreign key (tenant_id, conversation_id)
    references public.conversations (tenant_id, id) on delete cascade
);

create schema private;

grant usage on schema private to authenticated;

create function private.member_tenant_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select tenant_id from public.tenant_users where user_id = (select auth.uid())
$$;

revoke execute on function private.member_tenant_ids() from public, anon;
grant execute on function private.member_tenant_ids() to authenticated;

alter table public.tenants enable row level security;
alter table public.tenant_users enable row level security;
alter table public.knowledge_items enable row level security;
alter table public.services enable row level security;
alter table public.availability_rules enable row level security;
alter table public.availability_exceptions enable row level security;
alter table public.contacts enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.appointments enable row level security;
alter table public.handoffs enable row level security;

create policy "Members can read their tenants"
  on public.tenants for select to authenticated
  using (id in (select private.member_tenant_ids()));

create policy "Users can read their own memberships"
  on public.tenant_users for select to authenticated
  using (user_id = (select auth.uid()));

create policy "Members manage their tenant's knowledge items"
  on public.knowledge_items for all to authenticated
  using (tenant_id in (select private.member_tenant_ids()))
  with check (tenant_id in (select private.member_tenant_ids()));

create policy "Members manage their tenant's services"
  on public.services for all to authenticated
  using (tenant_id in (select private.member_tenant_ids()))
  with check (tenant_id in (select private.member_tenant_ids()));

create policy "Members manage their tenant's availability rules"
  on public.availability_rules for all to authenticated
  using (tenant_id in (select private.member_tenant_ids()))
  with check (tenant_id in (select private.member_tenant_ids()));

create policy "Members manage their tenant's availability exceptions"
  on public.availability_exceptions for all to authenticated
  using (tenant_id in (select private.member_tenant_ids()))
  with check (tenant_id in (select private.member_tenant_ids()));

create policy "Members manage their tenant's contacts"
  on public.contacts for all to authenticated
  using (tenant_id in (select private.member_tenant_ids()))
  with check (tenant_id in (select private.member_tenant_ids()));

create policy "Members manage their tenant's conversations"
  on public.conversations for all to authenticated
  using (tenant_id in (select private.member_tenant_ids()))
  with check (tenant_id in (select private.member_tenant_ids()));

create policy "Members manage their tenant's messages"
  on public.messages for all to authenticated
  using (tenant_id in (select private.member_tenant_ids()))
  with check (tenant_id in (select private.member_tenant_ids()));

create policy "Members manage their tenant's appointments"
  on public.appointments for all to authenticated
  using (tenant_id in (select private.member_tenant_ids()))
  with check (tenant_id in (select private.member_tenant_ids()));

create policy "Members manage their tenant's handoffs"
  on public.handoffs for all to authenticated
  using (tenant_id in (select private.member_tenant_ids()))
  with check (tenant_id in (select private.member_tenant_ids()));
