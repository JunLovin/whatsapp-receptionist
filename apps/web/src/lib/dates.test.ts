import { describe, expect, it } from 'vitest';
import { addDays, addMonths, isDate, isTime, localParts, localToUtc, mondayOf } from './dates';

describe('dates', () => {
  it('moves across months and years', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
  });

  it('finds the Monday of a week', () => {
    expect(mondayOf('2027-01-06')).toBe('2027-01-04');
    expect(mondayOf('2027-01-04')).toBe('2027-01-04');
    expect(mondayOf('2027-01-10')).toBe('2027-01-04');
    expect(addDays('2026-12-28', 7)).toBe('2027-01-04');
  });

  it('converts local business time to UTC and back', () => {
    const start = localToUtc('2027-01-04', '09:30', 'America/Guayaquil');

    expect(start.toISOString()).toBe('2027-01-04T14:30:00.000Z');
    expect(localParts(start, 'America/Guayaquil')).toEqual({ date: '2027-01-04', time: '09:30' });
    expect(localToUtc('2027-07-05', '09:00', 'Europe/Madrid').toISOString()).toBe(
      '2027-07-05T07:00:00.000Z',
    );
  });

  it('validates dates and times from forms', () => {
    expect(isDate('2027-02-28')).toBe(true);
    expect(isDate('2027-02-30x')).toBe(false);
    expect(isTime('09:30')).toBe(true);
    expect(isTime('24:00')).toBe(false);
  });
});
