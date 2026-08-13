import test from 'node:test';
import assert from 'node:assert/strict';
import { calculatePaceSeconds, formatDurationSeconds, parseCsvEntries, parseDurationSeconds, summarizeEntries, validateImportedEntries, } from '../src/trainingData.js';
const comparableEntry = (entry) => ({
    date: entry.date,
    ...(entry.running ? { running: entry.running } : {}),
    ...(entry.exercises ? { exercises: entry.exercises } : {}),
    ...(entry.notes ? { notes: entry.notes } : {}),
});
test('validates and normalizes imported JSON entries', () => {
    const result = validateImportedEntries([
        {
            id: 'entry-1',
            date: '2026-08-12',
            running: { distanceKm: 2.8, time: '15:00' },
            exercises: { pushUps: 70 },
            notes: '  Good run  ',
        },
    ]);
    assert.deepEqual(result, [
        {
            id: 'entry-1',
            date: '2026-08-12',
            running: { distanceKm: 2.8, time: '15:00' },
            exercises: { pushUps: 70 },
            notes: 'Good run',
        },
    ]);
});
test('rejects invalid imported JSON shapes', () => {
    assert.equal(validateImportedEntries({}), 'Import file must contain a JSON array of entries.');
    assert.throws(() => validateImportedEntries([
        {
            id: 'entry-1',
            date: '2026-02-30',
            running: { distanceKm: 2.8, time: '15:00' },
        },
    ]), /Entry 1 needs a date in YYYY-MM-DD format/);
    assert.throws(() => validateImportedEntries([
        {
            id: 'entry-1',
            date: '2026-08-12',
            exercises: { pushUps: 12.5 },
        },
    ]), /exercise "pushUps" must be a whole number/);
});
test('parses CSV entries with dotted dates, comma decimals, notes, and counts', () => {
    const entries = parseCsvEntries([
        'date;run km;time;push-ups;crunches;pull-ups;notes',
        '2.01.2025;4,2;0:20:10;30;40;5;"easy, cold"',
        '3.01.2025;;;;;;rest day note',
        '4.01.2025;5;;;;;',
    ].join('\n'));
    assert.equal(entries.length, 3);
    assert.match(entries[0].id, /^[\da-f-]+$/i);
    assert.deepEqual(entries.map(comparableEntry), [
        {
            date: '2025-01-02',
            running: { distanceKm: 4.2, time: '0:20:10' },
            exercises: { pushUps: 30, crunches: 40, pullUps: 5 },
            notes: 'easy, cold',
        },
        {
            date: '2025-01-03',
            notes: 'rest day note',
        },
        {
            date: '2025-01-04',
            running: { distanceKm: 5 },
        },
    ]);
});
test('skips CSV rows that only contain a date', () => {
    const entries = parseCsvEntries(['date,run km,time,push-ups', '2025-01-02,,,', '2025-01-03,,,12'].join('\n'));
    assert.equal(entries.length, 1);
    assert.equal(entries[0].date, '2025-01-03');
    assert.deepEqual(entries[0].exercises, { pushUps: 12 });
});
test('summarizes entries by date without losing partial running data or notes', () => {
    const entries = [
        {
            id: 'run-1',
            date: '2026-08-12',
            running: { distanceKm: 2.8, time: '15:00' },
            exercises: { pushUps: 40 },
            notes: 'Morning',
        },
        {
            id: 'run-2',
            date: '2026-08-12',
            running: { distanceKm: 1.25 },
            exercises: { pushUps: 30, pullUps: 5 },
            notes: 'Evening',
        },
        {
            id: 'other',
            date: '2026-08-13',
            exercises: { crunches: 50 },
        },
    ];
    assert.deepEqual(summarizeEntries(entries), [
        {
            id: 'run-1',
            date: '2026-08-12',
            running: { distanceKm: 4.05, time: '15:00' },
            exercises: { pushUps: 70, pullUps: 5 },
            notes: 'Morning\nEvening',
        },
        {
            id: 'other',
            date: '2026-08-13',
            exercises: { crunches: 50 },
        },
    ]);
});
test('parses and formats durations', () => {
    assert.equal(parseDurationSeconds('15:00'), 900);
    assert.equal(parseDurationSeconds('1:05:30'), 3930);
    assert.equal(parseDurationSeconds('1:65'), null);
    assert.equal(parseDurationSeconds('abc'), null);
    assert.equal(formatDurationSeconds(900), '15:00');
    assert.equal(formatDurationSeconds(3930), '1:05:30');
});
test('calculates running pace in seconds per kilometer', () => {
    assert.equal(calculatePaceSeconds(2.8, '15:00'), 321);
    assert.equal(formatDurationSeconds(calculatePaceSeconds(2.8, '15:00') ?? 0), '5:21');
    assert.equal(calculatePaceSeconds(0, '15:00'), null);
    assert.equal(calculatePaceSeconds(5, 'not-time'), null);
});
