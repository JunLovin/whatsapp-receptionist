export interface Limit {
  max: number;
  windowMs: number;
}

const SWEEP_AT_KEYS = 10_000;

// ponytail: in-memory and per process; move the hits to Postgres if the API runs on more than one instance.
export function createRateLimiter(limits: Limit[], now = Date.now) {
  const longest = Math.max(...limits.map((limit) => limit.windowMs));
  const hits = new Map<string, number[]>();

  return function allow(key: string): boolean {
    const time = now();
    if (hits.size > SWEEP_AT_KEYS) {
      for (const [stored, times] of hits) {
        if (times.every((hit) => time - hit >= longest)) hits.delete(stored);
      }
    }

    const recent = (hits.get(key) ?? []).filter((hit) => time - hit < longest);
    const blocked = limits.some(
      (limit) => recent.filter((hit) => time - hit < limit.windowMs).length >= limit.max,
    );
    if (!blocked) recent.push(time);
    hits.set(key, recent);
    return !blocked;
  };
}
