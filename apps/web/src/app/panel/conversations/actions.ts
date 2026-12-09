'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

export async function takeOver(conversationId: string) {
  const supabase = await createClient();
  const { error } = await supabase
    .from('conversations')
    .update({ status: 'human' })
    .eq('id', conversationId);
  if (error) throw error;
  revalidatePath(`/panel/conversations/${conversationId}`);
}

export async function returnToBot(conversationId: string) {
  const supabase = await createClient();
  const { error } = await supabase
    .from('conversations')
    .update({ status: 'bot' })
    .eq('id', conversationId);
  if (error) throw error;
  await supabase
    .from('handoffs')
    .update({ resolved_at: new Date().toISOString() })
    .eq('conversation_id', conversationId)
    .is('resolved_at', null);
  revalidatePath(`/panel/conversations/${conversationId}`);
}

export async function deleteContact(contactId: string) {
  const supabase = await createClient();
  const { error } = await supabase.from('contacts').delete().eq('id', contactId);
  if (error) throw error;
  redirect('/panel/conversations');
}
