import type { DueReminder } from './adapters/postgres/jobs.ts';
import type { loadConfig } from './config.ts';
import type { createContainer } from './container.ts';
import { cloudApiClient } from './whatsapp/cloud-api.ts';

export interface ReminderDependencies {
  claimDue(): Promise<DueReminder[]>;
  release(reminder: DueReminder): Promise<void>;
  send(reminder: DueReminder, parameters: string[]): Promise<void>;
  record(reminder: DueReminder, body: string): Promise<void>;
}

export interface JobDependencies {
  demoTenantId: string;
  cleanDemo(tenantId: string): Promise<number>;
  reminders: ReminderDependencies | null;
  log(message: string, details?: unknown): void;
}

export function reminderParameters({ contactName, service, startsAt, timeZone }: DueReminder) {
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('es-EC', { timeZone, ...options }).format(startsAt);
  const day = `${part({ weekday: 'long' })} ${part({ day: 'numeric' })} de ${part({ month: 'long' })}`;
  const time = part({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return [contactName?.split(' ')[0] || 'de nuevo', service, day, time];
}

export function reminderText([name, service, day, time]: string[]) {
  return `Hola ${name}, te recordamos tu cita de ${service} el ${day} a las ${time}. ¿Nos confirmas tu asistencia?`;
}

export async function runJobs({ demoTenantId, cleanDemo, reminders, log }: JobDependencies) {
  try {
    const deleted = await cleanDemo(demoTenantId);
    if (deleted > 0) log(`Deleted ${deleted} demo visitors inactive for 24 hours.`);
  } catch (error) {
    log('Could not clean up the demo.', error);
  }

  if (!reminders) return;
  let due: DueReminder[];
  try {
    due = await reminders.claimDue();
  } catch (error) {
    log('Could not look for due reminders.', error);
    return;
  }

  for (const reminder of due) {
    const parameters = reminderParameters(reminder);
    try {
      await reminders.send(reminder, parameters);
    } catch (error) {
      log(`Could not send the reminder for appointment ${reminder.appointmentId}.`, error);
      await reminders
        .release(reminder)
        .catch((releaseError) =>
          log(`Could not release the reminder for ${reminder.appointmentId}.`, releaseError),
        );
      continue;
    }
    await reminders
      .record(reminder, reminderText(parameters))
      .catch((error) => log(`Could not store the reminder for ${reminder.appointmentId}.`, error));
  }
}

export function jobDependencies(
  config: ReturnType<typeof loadConfig>,
  container: ReturnType<typeof createContainer>,
  log: JobDependencies['log'],
): JobDependencies {
  const whatsapp = config.whatsapp;
  const template = whatsapp?.reminderTemplate;
  const client = whatsapp && cloudApiClient(whatsapp);
  return {
    demoTenantId: config.demoTenantId,
    cleanDemo: container.jobs.cleanDemo,
    reminders:
      client && template
        ? {
            claimDue: container.jobs.claimDueReminders,
            release: (reminder) => container.jobs.releaseReminder(reminder.appointmentId),
            send: (reminder, parameters) =>
              client.sendTemplate(reminder.phoneNumberId, reminder.phone, {
                name: template,
                language: whatsapp.reminderLanguage,
                parameters,
              }),
            record: async (reminder, body) => {
              const conversation = await container.conversations.open(
                reminder.tenantId,
                reminder.phone,
              );
              await container.conversations.addMessage(conversation, {
                author: 'bot',
                body,
                category: 'utility',
              });
            },
          }
        : null,
    log,
  };
}

export function startJobs(run: () => Promise<void>, everyMs: number) {
  void run();
  const timer = setInterval(() => void run(), everyMs);
  timer.unref();
  return () => clearInterval(timer);
}
