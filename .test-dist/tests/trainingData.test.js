import test from 'node:test';
import assert from 'node:assert/strict';
import { buildImportPreviewRows, calculatePaceSeconds, createTrainingLogFile, defaultExerciseTypes, exerciseTypes, findDuplicateImportEntries, formatDurationSeconds, formatExerciseInputValue, getExerciseValue, parseCsvEntries, parseDurationSeconds, parseExerciseInput, parseRunningInput, summarizeEntries, validateImportedEntries, validateTrainingLogFile, } from '../src/trainingData.js';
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
            exercises: { pushUps: 70, pullUps: { total: 18, sets: [5, 6, 7] } },
            notes: '  Good run  ',
        },
    ]);
    assert.deepEqual(result, [
        {
            id: 'entry-1',
            date: '2026-08-12',
            exercises: {
                running: { distanceKm: 2.8, time: '15:00' },
                pushUps: { total: 70 },
                pullUps: { total: 18, sets: [5, 6, 7] },
            },
            notes: 'Good run',
        },
    ]);
});
test('parses exercise totals and comma-separated sets', () => {
    assert.deepEqual(parseExerciseInput('40'), { sets: [40], total: 40 });
    assert.deepEqual(parseExerciseInput('5,6,7,8'), {
        sets: [5, 6, 7, 8],
        total: 26,
    });
    assert.equal(parseExerciseInput(''), null);
    assert.equal(parseExerciseInput('5,,7'), 'Use whole numbers like 40 or sets like 5,6,7,8.');
});
test('parses multiple running sets from form input', () => {
    assert.deepEqual(parseRunningInput('3.79,2.1', '0:31:04,0:12:00'), {
        distanceKm: 5.89,
        time: '43:04',
        sets: [
            { distanceKm: 3.79, time: '0:31:04' },
            { distanceKm: 2.1, time: '0:12:00' },
        ],
    });
    assert.equal(parseRunningInput('3.79,2.1', '0:31:04'), 'Running distance and time need the same number of sets.');
});
test('parses multiple distance and time exercise sets', () => {
    assert.deepEqual(parseExerciseInput('3.79,0:31:04;2.1,0:12:00', 'distanceTime'), {
        distanceKm: 5.89,
        time: '43:04',
        sets: [
            { distanceKm: 3.79, time: '0:31:04' },
            { distanceKm: 2.1, time: '0:12:00' },
        ],
    });
});
test('parses weighted bench press set notation', () => {
    assert.deepEqual(parseExerciseInput('90+95+20*60', 'weightedSets'), {
        total: 22,
        sets: [
            { reps: 1, weight: 90 },
            { reps: 1, weight: 95 },
            { reps: 20, weight: 60 },
        ],
    });
    assert.deepEqual(parseExerciseInput('90,95,20*60', 'weightedSets'), {
        total: 22,
        sets: [
            { reps: 1, weight: 90 },
            { reps: 1, weight: 95 },
            { reps: 20, weight: 60 },
        ],
    });
    assert.deepEqual(parseExerciseInput('(5+5+5+5)*70+5*80', 'weightedSets'), {
        total: 25,
        sets: [
            { reps: 5, weight: 70 },
            { reps: 5, weight: 70 },
            { reps: 5, weight: 70 },
            { reps: 5, weight: 70 },
            { reps: 5, weight: 80 },
        ],
    });
    assert.deepEqual(parseExerciseInput('4*5*72.5+5*82.5', 'weightedSets'), {
        total: 25,
        sets: [
            { reps: 5, weight: 72.5 },
            { reps: 5, weight: 72.5 },
            { reps: 5, weight: 72.5 },
            { reps: 5, weight: 72.5 },
            { reps: 5, weight: 82.5 },
        ],
    });
    assert.deepEqual(parseExerciseInput('(6*60+4*70+2*85)+90*3+80*6+70*8+60*12', 'weightedSets'), {
        total: 41,
        sets: [
            { reps: 6, weight: 60 },
            { reps: 4, weight: 70 },
            { reps: 2, weight: 85 },
            { reps: 3, weight: 90 },
            { reps: 6, weight: 80 },
            { reps: 8, weight: 70 },
            { reps: 12, weight: 60 },
        ],
    });
});
test('formats weighted exercise input with comma separators', () => {
    const entry = {
        id: 'bench',
        date: '2025-01-02',
        exercises: {
            benchPress: {
                total: 41,
                sets: [
                    { reps: 6, weight: 60 },
                    { reps: 4, weight: 70 },
                    { reps: 2, weight: 85 },
                    { reps: 1, weight: 90 },
                    { reps: 6, weight: 80 },
                    { reps: 10, weight: 70 },
                    { reps: 12, weight: 60 },
                ],
            },
        },
    };
    assert.equal(formatExerciseInputValue(entry, 'benchPress', 'weightedSets'), '6*60,4*70,2*85,1*90,6*80,10*70,12*60');
});
test('validates versioned training log files and legacy entry arrays', () => {
    const entries = [
        {
            id: 'entry-1',
            date: '2026-08-12',
            running: { distanceKm: 2.8, time: '15:00' },
        },
    ];
    const migratedEntries = [
        {
            id: 'entry-1',
            date: '2026-08-12',
            exercises: { running: { distanceKm: 2.8, time: '15:00' } },
        },
    ];
    assert.deepEqual(validateTrainingLogFile(createTrainingLogFile(entries)), migratedEntries);
    assert.deepEqual(validateTrainingLogFile(entries), migratedEntries);
    assert.equal(validateTrainingLogFile({ schemaVersion: 999, entries }), 'Unsupported training log schema version. Expected 3.');
    assert.equal(validateTrainingLogFile({ schemaVersion: 2, entries: {} }), 'Training log file entries must be an array.');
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
            exercises: {
                running: { distanceKm: 4.2, time: '0:20:10' },
                pushUps: { total: 30 },
                crunches: { total: 40 },
                pullUps: { total: 5 },
            },
            notes: 'easy, cold',
        },
        {
            date: '2025-01-03',
            notes: 'rest day note',
        },
        {
            date: '2025-01-04',
            exercises: { running: { distanceKm: 5 } },
        },
    ]);
});
test('parses running CSV with blank date header', () => {
    const entries = parseCsvEntries([',Distance,Run Time', '14.01.2023,3.79,0:31:04'].join('\n'));
    assert.deepEqual(entries.map(comparableEntry), [
        {
            date: '2023-01-14',
            exercises: { running: { distanceKm: 3.79, time: '0:31:04' } },
        },
    ]);
});
test('parses running CSV with multiple sets', () => {
    const entries = parseCsvEntries([',Distance,Run Time', '14.01.2023,3.79+2.1,0:31:04+0:12:00'].join('\n'));
    assert.deepEqual(entries.map(comparableEntry), [
        {
            date: '2023-01-14',
            exercises: {
                running: {
                    distanceKm: 5.89,
                    time: '43:04',
                    sets: [
                        { distanceKm: 3.79, time: '0:31:04' },
                        { distanceKm: 2.1, time: '0:12:00' },
                    ],
                },
            },
        },
    ]);
});
test('skips CSV rows that only contain a date', () => {
    const entries = parseCsvEntries(['date,run km,time,push-ups', '2025-01-02,,,', '2025-01-03,,,12'].join('\n'));
    assert.equal(entries.length, 1);
    assert.equal(entries[0].date, '2025-01-03');
    assert.deepEqual(entries[0].exercises, { pushUps: { total: 12 } });
});
test('parses tab-delimited weighted exercise imports', () => {
    exerciseTypes.splice(0, exerciseTypes.length, {
        key: 'benchPress',
        label: 'Bench press',
        kind: 'weightedSets',
    });
    try {
        const entries = parseCsvEntries([
            'date\tbench press',
            '19.01.2025\t90+95+20*60',
            '20.01.2025\t(5+5+5+5)*70+5*80',
        ].join('\n'));
        assert.deepEqual(entries.map(comparableEntry), [
            {
                date: '2025-01-19',
                exercises: {
                    benchPress: {
                        total: 22,
                        sets: [
                            { reps: 1, weight: 90 },
                            { reps: 1, weight: 95 },
                            { reps: 20, weight: 60 },
                        ],
                    },
                },
            },
            {
                date: '2025-01-20',
                exercises: {
                    benchPress: {
                        total: 25,
                        sets: [
                            { reps: 5, weight: 70 },
                            { reps: 5, weight: 70 },
                            { reps: 5, weight: 70 },
                            { reps: 5, weight: 70 },
                            { reps: 5, weight: 80 },
                        ],
                    },
                },
            },
        ]);
    }
    finally {
        exerciseTypes.splice(0, exerciseTypes.length, ...defaultExerciseTypes);
    }
});
test('parses comma-delimited weighted imports with blank date header', () => {
    const discoveredExerciseTypes = [];
    try {
        const entries = parseCsvEntries([
            ',Bench Press',
            '27.01.2025,4*5*72.5+5*82.5',
            '13.08.2025,(6*60+4*70+2*85)+90*3+80*6+70*8+60*12',
        ].join('\n'), {
            onExerciseTypesDiscovered: (nextExerciseTypes) => {
                discoveredExerciseTypes.push(...nextExerciseTypes);
            },
        });
        assert.deepEqual(discoveredExerciseTypes, [
            { key: 'benchPress', label: 'Bench Press', kind: 'weightedSets' },
        ]);
        assert.deepEqual(entries.map(comparableEntry), [
            {
                date: '2025-01-27',
                exercises: {
                    benchPress: {
                        total: 25,
                        sets: [
                            { reps: 5, weight: 72.5 },
                            { reps: 5, weight: 72.5 },
                            { reps: 5, weight: 72.5 },
                            { reps: 5, weight: 72.5 },
                            { reps: 5, weight: 82.5 },
                        ],
                    },
                },
            },
            {
                date: '2025-08-13',
                exercises: {
                    benchPress: {
                        total: 41,
                        sets: [
                            { reps: 6, weight: 60 },
                            { reps: 4, weight: 70 },
                            { reps: 2, weight: 85 },
                            { reps: 3, weight: 90 },
                            { reps: 6, weight: 80 },
                            { reps: 8, weight: 70 },
                            { reps: 12, weight: 60 },
                        ],
                    },
                },
            },
        ]);
    }
    finally {
        exerciseTypes.splice(0, exerciseTypes.length, ...defaultExerciseTypes);
    }
});
test('keeps configured CSV set exercises and discovers separate weighted columns', () => {
    exerciseTypes.splice(0, exerciseTypes.length, {
        key: 'dips',
        label: 'Dips',
        kind: 'sets',
    });
    let changedExerciseTypes = [];
    try {
        const entries = parseCsvEntries([
            '\tDips\tDeadlift\tNotes',
            '2.01.2025\t34\t5*70+5*110+5*110\t',
            '5.01.2025\t12+12+12\t\t',
            '6.01.2025\t3*10\t\t',
        ].join('\n'), {
            onExerciseTypesChanged: (nextExerciseTypes) => {
                changedExerciseTypes = nextExerciseTypes;
            },
        });
        assert.deepEqual(changedExerciseTypes, [
            { key: 'dips', label: 'Dips', kind: 'sets' },
            { key: 'deadlift', label: 'Deadlift', kind: 'weightedSets' },
        ]);
        assert.deepEqual(entries.map(comparableEntry), [
            {
                date: '2025-01-02',
                exercises: {
                    dips: { total: 34 },
                    deadlift: {
                        total: 15,
                        sets: [
                            { reps: 5, weight: 70 },
                            { reps: 5, weight: 110 },
                            { reps: 5, weight: 110 },
                        ],
                    },
                },
            },
            {
                date: '2025-01-05',
                exercises: {
                    dips: { total: 36, sets: [12, 12, 12] },
                },
            },
            {
                date: '2025-01-06',
                exercises: {
                    dips: { total: 30, sets: [10, 10, 10] },
                },
            },
        ]);
    }
    finally {
        exerciseTypes.splice(0, exerciseTypes.length, ...defaultExerciseTypes);
    }
});
test('uses weighted exercise volume as the displayed exercise value', () => {
    const entry = {
        id: 'bench',
        date: '2025-01-02',
        exercises: {
            benchPress: {
                total: 31,
                sets: [
                    { reps: 10, weight: 60 },
                    { reps: 10, weight: 80 },
                    { reps: 7, weight: 80 },
                    { reps: 4, weight: 80 },
                ],
            },
        },
    };
    assert.equal(getExerciseValue(entry, 'benchPress'), 2280);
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
            exercises: {
                running: {
                    distanceKm: 4.05,
                    time: '15:00',
                    sets: [{ distanceKm: 2.8, time: '15:00' }, { distanceKm: 1.25 }],
                },
                pushUps: { total: 70, sets: [40, 30] },
                pullUps: { total: 5 },
            },
            notes: 'Morning\nEvening',
        },
        {
            id: 'other',
            date: '2026-08-13',
            exercises: { crunches: { total: 50 } },
        },
    ]);
});
test('detects duplicate import entries before merging', () => {
    const existingEntries = [
        {
            id: 'saved',
            date: '2026-08-12',
            running: { distanceKm: 2.8, time: '15:00' },
            exercises: { pushUps: 70 },
            notes: 'Morning',
        },
    ];
    const importedEntries = [
        {
            id: 'imported',
            date: '2026-08-12',
            running: { distanceKm: 2.8, time: '15:00' },
            exercises: { pushUps: 70 },
            notes: ' Morning ',
        },
    ];
    assert.deepEqual(findDuplicateImportEntries(existingEntries, importedEntries).map(comparableEntry), [
        {
            date: '2026-08-12',
            exercises: {
                running: { distanceKm: 2.8, time: '15:00' },
                pushUps: { total: 70 },
            },
            notes: 'Morning',
        },
    ]);
});
test('allows same-date import entries with different values', () => {
    const existingEntries = [
        {
            id: 'saved',
            date: '2026-08-12',
            running: { distanceKm: 2.8, time: '15:00' },
        },
    ];
    const importedEntries = [
        {
            id: 'imported',
            date: '2026-08-12',
            exercises: { pushUps: 70 },
        },
    ];
    assert.deepEqual(findDuplicateImportEntries(existingEntries, importedEntries), []);
});
test('builds import preview rows for add, merge, and skip actions', () => {
    const existingEntries = [
        {
            id: 'saved-run',
            date: '2026-08-12',
            running: { distanceKm: 2.8, time: '15:00' },
        },
        {
            id: 'saved-counts',
            date: '2026-08-13',
            exercises: { pushUps: 40 },
        },
    ];
    const importedEntries = [
        {
            id: 'new-date',
            date: '2026-08-14',
            notes: 'Rest',
        },
        {
            id: 'same-date-different-data',
            date: '2026-08-13',
            exercises: { crunches: 50 },
        },
        {
            id: 'duplicate-run',
            date: '2026-08-12',
            running: { distanceKm: 2.8, time: '15:00' },
        },
    ];
    assert.deepEqual(buildImportPreviewRows(existingEntries, importedEntries).map((row) => ({
        action: row.action,
        date: row.entry.date,
    })), [
        { action: 'add', date: '2026-08-14' },
        { action: 'merge', date: '2026-08-13' },
        { action: 'skip', date: '2026-08-12' },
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
