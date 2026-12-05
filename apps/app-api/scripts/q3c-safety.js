import { request as httpsRequest } from 'node:https';

export function validateTestDatabaseUrl(testUrl, databaseUrl) {
    let url;
    try {
        url = new URL(testUrl);
    } catch {
        throw new Error('TEST_DATABASE_URL must be a valid PostgreSQL URL.');
    }
    if (
        !['postgres:', 'postgresql:'].includes(url.protocol) ||
        url.hostname !== '127.0.0.1' ||
        (url.port || '5432') !== '5432' ||
        url.pathname !== '/study_alarm_test' ||
        !url.username ||
        !url.password ||
        url.search ||
        url.hash
    ) {
        throw new Error(
            'TEST_DATABASE_URL must target the dedicated local study_alarm_test database.',
        );
    }
    if (databaseUrl) {
        let configured;
        try {
            configured = new URL(databaseUrl);
        } catch {
            throw new Error('DATABASE_URL is invalid.');
        }
        if (configured.search || configured.hash || configured.pathname === url.pathname) {
            throw new Error('TEST_DATABASE_URL must not point at DATABASE_URL.');
        }
    }
    return url;
}

export function validateMigrations(migrationFiles, rows) {
    return (
        migrationFiles.length === 7 &&
        rows.length === 7 &&
        migrationFiles.every(
            (item, index) =>
                item.hash === rows[index].hash &&
                item.folderMillis === Number(rows[index].created_at),
        )
    );
}

export function createSingleRequestTransport(requestImpl) {
    return (url, init) =>
        new Promise((resolve, reject) => {
            const request = requestImpl(
                url,
                {
                    method: init.method,
                    headers: init.headers,
                    signal: init.signal,
                    agent: false,
                },
                (response) => {
                    const chunks = [];
                    let size = 0;
                    response.on('data', (chunk) => {
                        size += chunk.length;
                        if (size > 1024 * 1024)
                            response.destroy(new Error('Provider response too large.'));
                        else chunks.push(chunk);
                    });
                    response.on('error', () => reject(new Error('Provider response failed.')));
                    response.on('aborted', () =>
                        reject(new Error('Provider response was aborted.')),
                    );
                    response.on('end', () => {
                        const headers = new Headers();
                        for (const [name, value] of Object.entries(response.headers)) {
                            if (value !== undefined)
                                headers.set(name, Array.isArray(value) ? value.join(', ') : value);
                        }
                        const status = response.statusCode;
                        if (!status || status < 200 || status > 599) {
                            reject(new Error('Provider returned an invalid status.'));
                            return;
                        }
                        const body = [204, 205, 304].includes(status)
                            ? null
                            : Buffer.concat(chunks);
                        resolve(new Response(body, { status, headers }));
                    });
                },
            );
            request.on('error', () => reject(new Error('Provider request failed.')));
            request.end(init.body);
        });
}

export const singleRequestTransport = createSingleRequestTransport(httpsRequest);
