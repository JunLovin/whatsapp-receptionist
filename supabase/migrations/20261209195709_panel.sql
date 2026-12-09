alter table public.tenants add column welcome_message text not null default '';

create function private.owner_tenant_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select tenant_id from public.tenant_users
  where user_id = (select auth.uid()) and role = 'owner'
$$;

revoke execute on function private.owner_tenant_ids() from public, anon;
grant execute on function private.owner_tenant_ids() to authenticated;

revoke update on public.tenants from anon, authenticated;
grant update (name, personality_prompt, welcome_message, whatsapp_phone_number_id)
  on public.tenants to authenticated;

create policy "Owners can update their tenant's settings"
  on public.tenants for update to authenticated
  using (id in (select private.owner_tenant_ids()))
  with check (id in (select private.owner_tenant_ids()));

alter publication supabase_realtime add table public.conversations, public.messages;
