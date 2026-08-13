import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { summarizeEntries, validateImportedEntries } from './src/trainingData.js';
const readRequestBody = (request) => new Promise((resolveBody, reject) => {
    let body = '';
    request.on('data', (chunk) => {
        body += chunk.toString();
    });
    request.on('end', () => resolveBody(body));
    request.on('error', reject);
});
const sendJson = (response, statusCode, payload) => {
    response.statusCode = statusCode;
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify(payload));
};
export const createTrainingLogFileApi = (dataFilePath) => async (request, response) => {
    try {
        if (request.method === 'GET') {
            const data = await readFile(dataFilePath, 'utf8').catch(() => '[]');
            response.statusCode = 200;
            response.setHeader('Content-Type', 'application/json');
            response.end(data);
            return;
        }
        if (request.method === 'PUT') {
            const body = await readRequestBody(request);
            let parsed;
            try {
                parsed = JSON.parse(body);
            }
            catch {
                sendJson(response, 400, { error: 'Invalid JSON.' });
                return;
            }
            let validatedEntries;
            try {
                validatedEntries = validateImportedEntries(parsed);
            }
            catch (error) {
                sendJson(response, 400, {
                    error: error instanceof Error ? error.message : 'Invalid training log.',
                });
                return;
            }
            if (typeof validatedEntries === 'string') {
                sendJson(response, 400, { error: validatedEntries });
                return;
            }
            const entries = summarizeEntries(validatedEntries);
            await mkdir(dirname(dataFilePath), { recursive: true });
            await writeFile(dataFilePath, `${JSON.stringify(entries, null, 2)}\n`);
            sendJson(response, 200, entries);
            return;
        }
        sendJson(response, 405, { error: 'Method not allowed.' });
    }
    catch {
        sendJson(response, 500, { error: 'Unable to access training log.' });
    }
};
