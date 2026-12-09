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

// ponytail: timers and queues live in memory on one API instance, and a restart drops pending replies (messages stay stored); move to a Postgres job queue when the API scales out.
export function createDispatcher({ delayMs, run, onError }: DispatcherOptions) {
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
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

  return {
    schedule(job: ReplyJob) {
      const key = `${job.tenantId}:${job.contact}`;
      clearTimeout(timers.get(key));
      timers.set(
        key,
        setTimeout(() => {
          timers.delete(key);
          enqueue(key, job);
        }, delayMs),
      );
    },
  };
}
