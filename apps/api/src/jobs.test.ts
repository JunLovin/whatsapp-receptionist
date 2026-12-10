import { describe, expect, it, vi } from 'vitest';
import type { DueReminder } from './adapters/postgres/jobs.ts';
import { type JobDependencies, reminderParameters, reminderText, runJobs } from './jobs.ts';

const REMINDER: DueReminder = {
  appointmentId: 'appointment-1',
  tenantId: 'tenant-1',
  phoneNumberId: '123',
  timeZone: 'America/Guayaquil',
  phone: '593990000001',
  contactName: 'Ana Torres',
  service: 'Limpieza dental',
  startsAt: new Date('2026-12-10T15:00:00Z'),
};

function setup(due: DueReminder[] = [REMINDER], overrides: Partial<JobDependencies> = {}) {
  const reminders = {
    claimDue: vi.fn(async () => due),
    release: vi.fn(async () => {}),
    send: vi.fn(async () => {}),
    record: vi.fn(async () => {}),
  };
  const deps: JobDependencies = {
    demoTenantId: 'demo',
    cleanDemo: vi.fn(async () => 0),
    reminders,
    log: vi.fn(),
    ...overrides,
  };
  return { deps, reminders };
}

describe('reminderParameters', () => {
  it('writes the first name, the service, the local day and the time', () => {
    expect(reminderParameters(REMINDER)).toEqual([
      'Ana',
      'Limpieza dental',
      'jueves 10 de diciembre',
      '10:00',
    ]);
  });

  it('greets a customer without a name', () => {
    const [name] = reminderParameters({ ...REMINDER, contactName: null });
    expect(reminderText([name ?? '', 'x', 'y', 'z'])).toMatch(/^Hola de nuevo, te recordamos/);
  });
});

describe('runJobs', () => {
  it('cleans up the demo, then sends and stores each due reminder', async () => {
    const { deps, reminders } = setup();

    await runJobs(deps);

    expect(deps.cleanDemo).toHaveBeenCalledWith('demo');
    expect(reminders.send).toHaveBeenCalledWith(REMINDER, [
      'Ana',
      'Limpieza dental',
      'jueves 10 de diciembre',
      '10:00',
    ]);
    expect(reminders.record).toHaveBeenCalledWith(
      REMINDER,
      'Hola Ana, te recordamos tu cita de Limpieza dental el jueves 10 de diciembre a las 10:00. ¿Nos confirmas tu asistencia?',
    );
  });

  it('releases a reminder that could not be sent for the next pass, and goes on', async () => {
    const second = { ...REMINDER, appointmentId: 'appointment-2' };
    const { deps, reminders } = setup([REMINDER, second]);
    reminders.send.mockRejectedValueOnce(new Error('template not approved'));

    await runJobs(deps);

    expect(reminders.release).toHaveBeenCalledExactlyOnceWith(REMINDER);
    expect(reminders.record).toHaveBeenCalledTimes(1);
    expect(reminders.record).toHaveBeenCalledWith(second, expect.any(String));
    expect(deps.log).toHaveBeenCalledWith(
      'Could not send the reminder for appointment appointment-1.',
      expect.any(Error),
    );
  });

  it('claims nothing when reminders are off', async () => {
    const { deps, reminders } = setup([REMINDER], { reminders: null });

    await runJobs(deps);

    expect(reminders.claimDue).not.toHaveBeenCalled();
  });

  it('still sends reminders when the demo cleanup fails', async () => {
    const { deps, reminders } = setup([REMINDER], {
      cleanDemo: vi.fn(async () => {
        throw new Error('db down');
      }),
    });

    await runJobs(deps);

    expect(reminders.send).toHaveBeenCalled();
  });
});
