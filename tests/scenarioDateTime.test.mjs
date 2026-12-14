import assert from 'node:assert/strict';
import test from 'node:test';
import { formatScenarioRunDate, parseScenarioRunDate } from '../src/utils/scenarioDateTime.ts';

const timeOptions = { hour: '2-digit', minute: '2-digit' };

test('list and detail timestamps represent the same instant and show the same Turkey time', () => {
  const listValue = '2026-12-02T07:52:00Z';
  const detailValue = '2026-12-02 07:52:00';
  assert.equal(parseScenarioRunDate(listValue).getTime(), parseScenarioRunDate(detailValue).getTime());
  assert.equal(formatScenarioRunDate(listValue, timeOptions), '10:52');
  assert.equal(formatScenarioRunDate(detailValue, timeOptions), '10:52');
});

test('explicit timezone offsets are preserved without adding three hours twice', () => {
  for (const value of ['2026-12-02T10:52:00+03:00', '2026-12-02T02:52:00-05:00']) {
    assert.equal(formatScenarioRunDate(value, timeOptions), '10:52');
  }
});

test('timestamps without timezone support T separators and fractional seconds', () => {
  assert.equal(parseScenarioRunDate('2026-12-02T07:52:00.123').toISOString(), '2026-12-02T07:52:00.123Z');
});

test('Turkey time advances the date when UTC is near midnight', () => {
  assert.equal(formatScenarioRunDate('2026-12-01 22:15:00', {
    year: 'numeric', month: '2-digit', day: '2-digit',
  }), '02.12.2026');
  assert.equal(formatScenarioRunDate('2026-12-01 22:15:00', timeOptions), '01:15');
});

test('scenario times do not depend on the device timezone', () => {
  const originalTimezone = process.env.TZ;
  try {
    for (const timezone of ['UTC', 'Europe/Istanbul', 'America/New_York']) {
      process.env.TZ = timezone;
      assert.equal(formatScenarioRunDate('2026-12-02 07:52:00', timeOptions), '10:52');
      assert.equal(formatScenarioRunDate('2026-12-02T07:52:00Z', timeOptions), '10:52');
    }
  } finally {
    if (originalTimezone === undefined) delete process.env.TZ;
    else process.env.TZ = originalTimezone;
  }
});
