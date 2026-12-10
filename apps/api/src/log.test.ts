import { describe, expect, it, vi } from 'vitest';
import { createLog } from './log.ts';

describe('createLog', () => {
  it('reports the error alone, so the message with its phone number stays in the logs', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const report = { exception: vi.fn(), message: vi.fn() };
    const log = createLog(report);
    const error = new Error('WhatsApp API 500');

    log('Could not reply to 593990000001 on WhatsApp.', error);
    log('No tenant uses the WhatsApp number 123.');

    expect(report.exception).toHaveBeenCalledWith(error);
    expect(report.message).toHaveBeenCalledWith('No tenant uses the WhatsApp number 123.');
    expect(report.message).toHaveBeenCalledTimes(1);
  });
});
