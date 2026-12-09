import { redirect } from 'next/navigation';
import { cache } from 'react';
import { createClient } from './supabase/server';

export interface Member {
  userId: string;
  email: string;
  role: 'owner' | 'staff';
  tenant: { id: string; name: string; timeZone: string };
}

export const currentMember = cache(async (): Promise<Member | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data } = await supabase
    .from('tenant_users')
    .select('role, tenants(id, name, time_zone)')
    .eq('user_id', user.id)
    .order('created_at')
    .limit(1)
    .maybeSingle();
  if (!data?.tenants) return null;

  return {
    userId: user.id,
    email: user.email ?? '',
    role: data.role,
    tenant: { id: data.tenants.id, name: data.tenants.name, timeZone: data.tenants.time_zone },
  };
});

export async function requireMember(): Promise<Member> {
  const member = await currentMember();
  if (!member) redirect('/panel');
  return member;
}
