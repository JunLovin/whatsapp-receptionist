export interface SupabaseAuthOptions {
  url: string;
  secretKey: string;
  fetch?: typeof fetch;
}

export function supabaseAuth({ url, secretKey, fetch: send = fetch }: SupabaseAuthOptions) {
  const headers = { apikey: secretKey, 'content-type': 'application/json' };

  return {
    async userId(accessToken: string): Promise<string | null> {
      const response = await send(`${url}/auth/v1/user`, {
        headers: { ...headers, authorization: `Bearer ${accessToken}` },
      });
      if (response.status === 401 || response.status === 403) return null;
      if (!response.ok) throw new Error(`Supabase Auth answered ${response.status}.`);
      const user = (await response.json()) as { id?: string };
      return user.id ?? null;
    },

    async findOrCreateUser(email: string): Promise<string> {
      const response = await send(`${url}/auth/v1/admin/users`, {
        method: 'POST',
        headers: { ...headers, authorization: `Bearer ${secretKey}` },
        body: JSON.stringify({ email, email_confirm: true }),
      });
      const body = (await response.json()) as { id?: string; msg?: string };
      if (response.ok && body.id) return body.id;
      if (response.status === 422) return existingUserId(email);
      throw new Error(`Could not create the user: ${body.msg ?? response.status}`);
    },
  };

  async function existingUserId(email: string): Promise<string> {
    for (let page = 1; ; page++) {
      const response = await send(`${url}/auth/v1/admin/users?page=${page}&per_page=100`, {
        headers: { ...headers, authorization: `Bearer ${secretKey}` },
      });
      const { users } = (await response.json()) as { users: { id: string; email: string }[] };
      const user = users.find((candidate) => candidate.email === email.toLowerCase());
      if (user) return user.id;
      if (users.length < 100) throw new Error(`No user with the email ${email}.`);
    }
  }
}
