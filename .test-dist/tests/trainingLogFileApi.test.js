import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createTrainingLogFileApi } from '../trainingLogFileApi.js';
const createMockRequest = (method, body = '', headers = {}) => {
    const request = new EventEmitter();
    request.method = method;
    request.headers = headers;
    queueMicrotask(() => {
        if (body) {
            request.emit('data', Buffer.from(body));
        }
        request.emit('end');
    });
    return request;
};
const createMockResponse = () => {
    const response = {
        statusCode: 200,
        headers: {},
        body: '',
        setHeader(name, value) {
            response.headers[name] = value;
        },
        end(body) {
            response.body = body;
        },
    };
    return response;
};
const callApi = async (method, body = '', options = {}) => {
    const tempDir = await mkdtemp(join(tmpdir(), 'training-log-api-'));
    const dataFilePath = join(tempDir, 'training-log.json');
    const response = createMockResponse();
    try {
        if (options.initialData !== undefined) {
            await writeFile(dataFilePath, `${JSON.stringify(options.initialData, null, 2)}\n`);
        }
        const request = createMockRequest(method, body, options.headers);
        await createTrainingLogFileApi(dataFilePath)(request, response);
        return {
            dataFilePath,
            tempDir,
            response,
            json: response.body ? JSON.parse(response.body) : null,
        };
    }
    catch (error) {
        await rm(tempDir, { recursive: true, force: true });
        throw error;
    }
};
const cleanupApiCall = async (apiCall) => {
    await rm(apiCall.tempDir, { recursive: true, force: true });
};
test('API middleware rejects invalid JSON', async () => {
    const apiCall = await callApi('PUT', '{not valid json');
    try {
        assert.equal(apiCall.response.statusCode, 400);
        assert.deepEqual(apiCall.json, { error: 'Invalid JSON.' });
    }
    finally {
        await cleanupApiCall(apiCall);
    }
});
test('API middleware rejects invalid entry shapes', async () => {
    const apiCall = await callApi('PUT', JSON.stringify([
        {
            id: 'entry-1',
            date: '2026-08-12',
            running: { distanceKm: -1, time: '15:00' },
        },
    ]));
    try {
        assert.equal(apiCall.response.statusCode, 400);
        assert.match(apiCall.json.error, /Entry 1 running distance must be a positive number/);
    }
    finally {
        await cleanupApiCall(apiCall);
    }
});
test('API middleware writes normalized summarized entries', async () => {
    const apiCall = await callApi('PUT', JSON.stringify([
        {
            id: 'morning',
            date: '2026-08-12',
            running: { distanceKm: 2.8, time: '15:00' },
            exercises: { pushUps: 40 },
            notes: ' Morning ',
        },
        {
            id: 'evening',
            date: '2026-08-12',
            running: { distanceKm: 1.2, time: '6:00' },
            exercises: { pushUps: 30, pullUps: 4 },
            notes: 'Evening',
        },
    ]));
    try {
        const savedEntries = JSON.parse(await readFile(apiCall.dataFilePath, 'utf8'));
        const expectedEntries = [
            {
                id: 'morning',
                date: '2026-08-12',
                exercises: {
                    running: {
                        distanceKm: 4,
                        time: '21:00',
                        sets: [
                            { distanceKm: 2.8, time: '15:00' },
                            { distanceKm: 1.2, time: '6:00' },
                        ],
                    },
                    pushUps: { total: 70, sets: [40, 30] },
                    pullUps: { total: 4 },
                },
                notes: 'Morning\nEvening',
            },
        ];
        assert.equal(apiCall.response.statusCode, 200);
        assert.deepEqual(apiCall.json, expectedEntries);
        assert.deepEqual(savedEntries, {
            schemaVersion: 3,
            entries: expectedEntries,
        });
    }
    finally {
        await cleanupApiCall(apiCall);
    }
});
test('API middleware writes data atomically through a temporary file', async () => {
    const nextEntries = [
        {
            id: 'entry-1',
            date: '2026-08-12',
            exercises: { running: { distanceKm: 2.8, time: '15:00' } },
        },
    ];
    const apiCall = await callApi('PUT', JSON.stringify(nextEntries));
    try {
        const tempDirFiles = await readdir(apiCall.tempDir);
        const savedEntries = JSON.parse(await readFile(apiCall.dataFilePath, 'utf8'));
        assert.equal(apiCall.response.statusCode, 200);
        assert.deepEqual(savedEntries, {
            schemaVersion: 3,
            entries: nextEntries,
        });
        assert.deepEqual(tempDirFiles, ['training-log.json']);
    }
    finally {
        await cleanupApiCall(apiCall);
    }
});
test('API middleware accepts versioned training log file writes', async () => {
    const apiCall = await callApi('PUT', JSON.stringify({
        schemaVersion: 3,
        entries: [
            {
                id: 'entry-1',
                date: '2026-08-12',
                notes: ' Saved ',
            },
        ],
    }));
    try {
        const savedLogFile = JSON.parse(await readFile(apiCall.dataFilePath, 'utf8'));
        const expectedEntries = [
            {
                id: 'entry-1',
                date: '2026-08-12',
                notes: 'Saved',
            },
        ];
        assert.equal(apiCall.response.statusCode, 200);
        assert.deepEqual(apiCall.json, expectedEntries);
        assert.deepEqual(savedLogFile, {
            schemaVersion: 3,
            entries: expectedEntries,
        });
    }
    finally {
        await cleanupApiCall(apiCall);
    }
});
test('API middleware rejects unsupported training log schema versions', async () => {
    const apiCall = await callApi('PUT', JSON.stringify({
        schemaVersion: 999,
        entries: [],
    }));
    try {
        assert.equal(apiCall.response.statusCode, 400);
        assert.deepEqual(apiCall.json, {
            error: 'Unsupported training log schema version. Expected 3.',
        });
    }
    finally {
        await cleanupApiCall(apiCall);
    }
});
test('API middleware creates timestamped backup before backup-enabled writes', async () => {
    const existingEntries = [
        {
            id: 'existing',
            date: '2026-08-11',
            exercises: { pushUps: 20 },
        },
    ];
    const nextEntries = [
        {
            id: 'next',
            date: '2026-08-12',
            exercises: { running: { distanceKm: 2.8, time: '15:00' } },
        },
    ];
    const apiCall = await callApi('PUT', JSON.stringify(nextEntries), {
        headers: { 'x-training-log-backup-reason': 'import' },
        initialData: existingEntries,
    });
    try {
        const backupFiles = await readdir(join(apiCall.tempDir, 'backups'));
        const backupContent = JSON.parse(await readFile(join(apiCall.tempDir, 'backups', backupFiles[0]), 'utf8'));
        const savedEntries = JSON.parse(await readFile(apiCall.dataFilePath, 'utf8'));
        assert.equal(apiCall.response.statusCode, 200);
        assert.equal(backupFiles.length, 1);
        assert.match(backupFiles[0], /^training-log-\d{17}-import\.json$/);
        assert.deepEqual(backupContent, existingEntries);
        assert.deepEqual(savedEntries, {
            schemaVersion: 3,
            entries: nextEntries,
        });
    }
    finally {
        await cleanupApiCall(apiCall);
    }
});
