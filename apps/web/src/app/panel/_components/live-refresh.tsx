'use client';

import type { RealtimeChannel } from '@supabase/supabase-js';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { createClient } from '@/lib/supabase/browser';

export function LiveRefresh({ channel, filter }: { channel: string; filter?: string }) {
  const router = useRouter();

  useEffect(() => {
    const supabase = createClient();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let subscription: RealtimeChannel | undefined;
    let active = true;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 300);
    };

    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      await supabase.realtime.setAuth(data.session?.access_token ?? null);
      subscription = supabase
        .channel(channel)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'messages', filter },
          refresh,
        )
        .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations' }, refresh)
        .subscribe();
    });

    return () => {
      active = false;
      clearTimeout(timer);
      if (subscription) supabase.removeChannel(subscription);
    };
  }, [channel, filter, router]);

  return null;
}
