export interface ReplyJob {
  tenantId: string;
  phoneNumberId: string;
  contact: string;
  messageId: string;
}

export interface DispatcherOptions {
  delayMs: number;
  run(job: ReplyJob): Promise<void>;
  onError(error: unknown, job: ReplyJob): void;
}

// ponytail: timers and queues live in memory on one API instance; drain() finishes them on a graceful shutdown, but a crash drops pending replies (messages stay stored). Move to a Postgres job queue when the API scales out.
export function createDispatcher({ delayMs, run, onError }: DispatcherOptions) {
  const pending = new Map<string, { job: ReplyJob; timer: ReturnType<typeof setTimeout> }>();
  const queues = new Map<string, Promise<void>>();

  function enqueue(key: string, job: ReplyJob) {
    const next = (queues.get(key) ?? Promise.resolve())
      .then(() => run(job))
      .catch((error) => onError(error, job))
      .finally(() => {
        if (queues.get(key) === next) queues.delete(key);
      });
    queues.set(key, next);
  }

  function fire(key: string) {
    const entry = pending.get(key);
    if (!entry) return;
    clearTimeout(entry.timer);
    pending.delete(key);
    enqueue(key, entry.job);
  }

  return {
    schedule(job: ReplyJob) {
      const key = `${job.tenantId}:${job.contact}`;
      clearTimeout(pending.get(key)?.timer);
      pending.set(key, { job, timer: setTimeout(() => fire(key), delayMs) });
    },
    async drain() {
      for (const key of [...pending.keys()]) fire(key);
      await Promise.all(queues.values());
    },
  };
}
