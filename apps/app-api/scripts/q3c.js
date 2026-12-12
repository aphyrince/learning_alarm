import { randomBytes, randomUUID, createHash } from 'node:crypto';
import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { eq } from 'drizzle-orm';
import {
    validateTestDatabaseUrl,
    validateMigrations,
    singleRequestTransport,
} from './q3c-safety.js';
import { createQ3cGenerationService, models } from './q3c-pipeline.js';
import { createClaimedTestJob } from './q3c-job.js';
import { estimateUsageCosts } from './q3c-cost.js';
import { readRequestByteLimits } from '../../integration-tests/q3b-provider-guard.js';
import { buildApp as buildAppApi } from '../dist/application.js';
import { createAuthRepository } from '../dist/modules/auth/repository.js';
import { createAuthService } from '../dist/modules/auth/service.js';
import { createUserRepository } from '../dist/modules/users/repository.js';
import { createUserService } from '../dist/modules/users/service.js';
import { createGenerationJobRepository } from '../dist/modules/generation-jobs/repository.js';
import { createGenerationJobService } from '../dist/modules/generation-jobs/service.js';
import { createAiQuestionClient } from '../dist/modules/generation-jobs/ai-client.js';
import { users, sessions } from '../dist/db/schema/users.js';
import { alarms } from '../dist/db/schema/alarms.js';
import { questionGenerationJobs, questions } from '../dist/db/schema/questions.js';
import { buildApp as buildAiApp } from '../../ai-question-api/dist/application.js';
const state = { stage: 'preflight', calls: { openai: 0, anthropic: 0, gemini: 0 } };
let pool, lockClient, app, aiApp, guard, execution;

try {
    if (
        process.env.NODE_ENV !== 'test' ||
        process.env.Q3C_CONFIRM !== 'RUN_ONCE' ||
        process.env.Q3C_ALLOW_TEST_DATABASE !== 'study_alarm_test'
    ) {
        throw new Error('Explicit test-mode confirmation is required.');
    }
    const url = validateTestDatabaseUrl(process.env.TEST_DATABASE_URL, process.env.DATABASE_URL);
    for (const [envName, model] of [
        ['OPENAI_MODEL', models.openai],
        ['ANTHROPIC_MODEL', models.anthropic],
        ['GEMINI_MODEL', models.gemini],
    ]) {
        if (process.env[envName] && process.env[envName] !== model) {
            throw new Error('Explicit model configuration does not match the test plan.');
        }
    }
    const keys = {
        openai: process.env.OPENAI_API_KEY,
        anthropic: process.env.ANTHROPIC_API_KEY,
        gemini: process.env.GOOGLE_AI_API_KEY || process.env.GOOGLE_API_KEY,
    };
    if (Object.values(keys).some((key) => !key))
        throw new Error('Provider credentials are missing.');
    const { limits, warnings } = readRequestByteLimits(process.env);
    state.requestByteLimits = limits;
    state.warnings = warnings;

    pool = new pg.Pool({
        host: '127.0.0.1',
        port: 5432,
        database: 'study_alarm_test',
        user: decodeURIComponent(url.username),
        password: decodeURIComponent(url.password),
        ssl: false,
        options: '-c search_path=public',
        max: 3,
        connectionTimeoutMillis: 5000,
    });
    lockClient = await pool.connect();
    const identity = await lockClient.query(
        'select current_database() as name, current_schema() as schema',
    );
    if (identity.rows[0]?.name !== 'study_alarm_test' || identity.rows[0]?.schema !== 'public') {
        throw new Error('Database identity mismatch.');
    }
    const migrationFiles = readMigrationFiles({ migrationsFolder: './drizzle' });
    const migrations = await lockClient.query(
        'select hash, created_at from drizzle.__drizzle_migrations order by created_at',
    );
    if (!validateMigrations(migrationFiles, migrations.rows)) {
        throw new Error('Migration state does not match the seven expected migrations.');
    }
    const lock = await lockClient.query(
        'select pg_try_advisory_lock($1, $2) as acquired',
        [1819306035, 20261204],
    );
    if (!lock.rows[0]?.acquired) throw new Error('Another Q-3C run is active.');

    state.stage = 'test_data';
    const db = drizzle(pool);
    const userId = randomUUID();
    const alarmId = randomUUID();
    const sessionId = randomUUID();
    const token = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const name = `q3c-${userId}`;
    state.userId = userId;
    state.alarmId = alarmId;
    state.sessionId = sessionId;
    await db.transaction(async (tx) => {
        await tx.insert(users).values({ id: userId, name, normalizedName: name });
        await tx
            .insert(sessions)
            .values({
                id: sessionId,
                userId,
                tokenHash,
                expiresAt: new Date(Date.now() + 3600000),
            });
        await tx.insert(alarms).values({
            id: alarmId,
            userId,
            time: '07:00',
            studyPrompt: 'English vocabulary',
            difficulty: '보통',
        });
    });

    execution = createQ3cGenerationService(keys, singleRequestTransport, limits);
    guard = execution.guard;
    const serviceToken = randomBytes(32).toString('base64url');
    aiApp = buildAiApp({
        logger: false,
        serviceToken,
        generationService: execution.service,
    });
    const aiClient = createAiQuestionClient({
        baseUrl: 'http://q3c.invalid',
        serviceToken,
        timeoutMs: 120000,
        fetchImpl: async (target, init) => {
            const response = await aiApp.inject({
                method: 'POST',
                url: new URL(target).pathname,
                headers: Object.fromEntries(new Headers(init.headers)),
                payload: init.body,
            });
            return new Response(response.payload, {
                status: response.statusCode,
                headers: { 'content-type': 'application/json' },
            });
        },
    });
    const repository = createGenerationJobRepository(db);
    let creationRepository, claimedJob;
    let claimConsumed = false;
    const scopedRepository = {
        ...repository,
        createForAlarm(...args) {
            if (!creationRepository) throw new Error('Test job creation is not active.');
            return creationRepository.createForAlarm(...args);
        },
        async claimNext() {
            if (!claimedJob || claimConsumed) throw new Error('Test job claim is unavailable.');
            claimConsumed = true;
            return claimedJob;
        },
    };
    const authService = createAuthService(createAuthRepository(db));
    app = buildAppApi({
        logger: false,
        serviceToken,
        authService,
        userService: createUserService(createUserRepository(db)),
        generationJobService: createGenerationJobService({
            repository: scopedRepository,
            aiClient,
            jobTtlHours: 1,
        }),
    });
    state.stage = 'job_creation';
    claimedJob = await createClaimedTestJob(
        db,
        createGenerationJobRepository,
        async (txRepository) => {
            creationRepository = txRepository;
            const created = await app.inject({
                method: 'POST',
                url: '/v1/question-generation-jobs',
                headers: { authorization: `Bearer ${token}` },
                payload: { alarmId, requestId: randomUUID() },
            });
            if (created.statusCode !== 202) throw new Error('Test job creation failed.');
            const id = created.json().job.jobId;
            state.jobId = id;
            return id;
        },
    );
    creationRepository = undefined;
    const jobId = claimedJob.id;
    state.stage = 'worker';
    const worker = await app.inject({
        method: 'POST',
        url: '/internal/v1/question-generation-jobs/process',
        headers: { 'x-service-token': serviceToken },
    });
    if (worker.statusCode !== 200 || worker.json().jobId !== jobId)
        throw new Error('Test worker failed.');
    state.worker = worker.json();
    state.stage = 'readback';
    const [job] = await db
        .select()
        .from(questionGenerationJobs)
        .where(eq(questionGenerationJobs.id, jobId));
    const rows = await db.select().from(questions).where(eq(questions.generationJobId, jobId));
    const success = job?.status === 'succeeded' && rows.length === 1;
    if (
        !job ||
        (job.status === 'succeeded' && !success) ||
        (job.status !== 'succeeded' && rows.length !== 0)
    ) {
        throw new Error('Job and question state are inconsistent.');
    }
    if (success) {
        const candidate = execution.candidate;
        const row = rows[0];
        if (
            !candidate ||
            job.userId !== userId ||
            row.ownerUserId !== userId ||
            ['topic', 'prompt', 'question', 'answer', 'explanation', 'difficulty'].some(
                (field) => row[field] !== candidate[field],
            ) ||
            JSON.stringify(row.selections) !== JSON.stringify(candidate.selections) ||
            validatorsFailed(execution.reviews)
        ) {
            throw new Error('Saved question does not match the validated candidate.');
        }
    }
    state.calls = guard.calls;
    state.jobStatus = job.status;
    state.question = success
        ? {
              id: rows[0].id,
              question: rows[0].question,
              selections: rows[0].selections,
              answer: rows[0].answer,
              explanation: rows[0].explanation,
          }
        : null;
    state.reviews = execution.reviews;
    state.diagnostics = execution.diagnostics;
    state.transaction = success ? 'commit_observed_rollback_not_tested' : 'no_question_persisted';
    state.stage = 'complete';
    if (!success) process.exitCode = 1;
} catch (error) {
    state.calls = guard?.calls ?? state.calls;
    if (execution) {
        state.reviews = execution.reviews;
        state.diagnostics = execution.diagnostics;
    }
    state.failure = 'Q3C_RUN_FAILED';
    const safeMessages = [
        'Explicit test-mode confirmation is required.',
        'TEST_DATABASE_URL must be a valid PostgreSQL URL.',
        'TEST_DATABASE_URL must target the dedicated local study_alarm_test database.',
        'DATABASE_URL is invalid.',
        'TEST_DATABASE_URL must not point at DATABASE_URL.',
        'Explicit model configuration does not match the test plan.',
        'Provider credentials are missing.',
        'Database identity mismatch.',
        'Migration state does not match the seven expected migrations.',
        'Another Q-3C run is active.',
        'Test job creation failed.',
        'Test job claim failed.',
        'Test worker failed.',
        'Job and question state are inconsistent.',
        'Saved question does not match the validated candidate.',
    ];
    if (error instanceof Error && safeMessages.includes(error.message))
        state.reason = error.message;
    if (typeof error?.code === 'string' && /^[0-9A-Z]{5}$/.test(error.code))
        state.sqlState = error.code;
    process.exitCode = 1;
} finally {
    if (execution) {
        state.costs = estimateUsageCosts(
            guard.calls,
            [...execution.diagnostics, ...guard.observations],
            models,
        );
    }
    try {
        await app?.close();
        await aiApp?.close();
        lockClient?.release();
        await pool?.end();
    } catch {
        state.cleanupFailure = true;
        process.exitCode = 1;
    }
    console.log(JSON.stringify(state));
}

function validatorsFailed(reviews) {
    return ['anthropic', 'gemini'].some(
        (name) =>
            !reviews[name] ||
            reviews[name].verdict !== 'pass' ||
            [
                'correctness',
                'answerAlignment',
                'ambiguity',
                'difficultyFit',
                'explanationCorrectness',
            ].some((field) => reviews[name][field] !== 'pass') ||
            reviews[name].reasonCodes.length !== 0,
    );
}
