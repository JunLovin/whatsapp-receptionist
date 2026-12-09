import { describe, expect, it, vi } from 'vitest';
import { supabaseAuth } from './supabase-auth.ts';

function auth(...responses: Response[]) {
  const fetch = vi.fn(async () => responses.shift() ?? new Response('{}'));
  return { fetch, auth: supabaseAuth({ url: 'http://supabase', secretKey: 'secret', fetch }) };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('supabaseAuth', () => {
  it('resolves the user behind an access token', async () => {
    const { auth: ok, fetch } = auth(json({ id: 'user-1' }));

    expect(await ok.userId('token')).toBe('user-1');
    expect(fetch).toHaveBeenCalledWith('http://supabase/auth/v1/user', {
      headers: expect.objectContaining({ authorization: 'Bearer token', apikey: 'secret' }),
    });
    expect(await auth(json({}, 401)).auth.userId('expired')).toBeNull();
    await expect(auth(json({}, 500)).auth.userId('token')).rejects.toThrow('500');
  });

  it('creates a user, or finds the one that already has the email', async () => {
    expect(await auth(json({ id: 'new' })).auth.findOrCreateUser('a@b.test')).toBe('new');
    const existing = auth(
      json({ msg: 'already registered' }, 422),
      json({ users: [{ id: 'old', email: 'a@b.test' }] }),
    );
    expect(await existing.auth.findOrCreateUser('A@b.test')).toBe('old');
  });
});
