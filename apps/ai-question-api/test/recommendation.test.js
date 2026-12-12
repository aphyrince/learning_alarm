import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { loadConfig } from '../dist/config/env.js';
import { createRecommendationAnalysisService } from '../dist/modules/generation/recommendation.js';
import { buildApp } from '../dist/application.js';
import { createQuestionGenerationService } from '../dist/modules/generation/create-service.js';

const topic = { studyPrompt: '자료구조', difficulty: '보통' };

test('recommendation analysis uses structured output and validates provider results', async () => {
    const bodies = [];
    const id = randomUUID();
    const config = loadConfig({
        NODE_ENV: 'test', AI_PROVIDER_MODE: 'live',
        OPENAI_API_KEY: 'test-openai', ANTHROPIC_API_KEY: 'test-anthropic', GOOGLE_AI_API_KEY: 'test-google',
    });
    const service = createRecommendationAnalysisService(config, async (_url, init) => {
        const body = JSON.parse(init.body);
        bodies.push(body);
        const result = body.response_format.json_schema.name === 'topic_tags'
            ? { tags: ['data-structures', 'stack'] }
            : { questionId: id };
        return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(result) } }] });
    });
    assert.deepEqual((await service.tags(topic)).tags, ['data-structures', 'stack']);
    const candidate = { id, prompt: '자료구조', question: '스택?', selections: ['a', 'b'], customDifficulty: null };
    assert.equal((await service.match({ ...topic, candidates: [candidate] })).questionId, id);
    assert.equal(bodies.length, 2);
    for (const body of bodies) {
        assert.equal(body.response_format.type, 'json_schema');
        assert.equal(body.response_format.json_schema.strict, true);
        assert.equal(body.max_completion_tokens, 512);
        assert.equal(JSON.stringify(body).includes('test-openai'), false);
    }
});

test('invalid model selections fail closed and internal endpoints require a service token', async (t) => {
    const config = loadConfig({
        NODE_ENV: 'test', AI_PROVIDER_MODE: 'live',
        OPENAI_API_KEY: 'test-openai', ANTHROPIC_API_KEY: 'test-anthropic', GOOGLE_AI_API_KEY: 'test-google',
    });

    const service = createRecommendationAnalysisService(config, async () => Response.json({
        choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ questionId: randomUUID() }) } }],
    }));
    await assert.rejects(service.match({
        ...topic, candidates: [{ id: randomUUID(), prompt: '자료구조', question: '스택?', selections: ['a', 'b'], customDifficulty: null }],
    }), { code: 'INVALID_RECOMMENDATION_ANALYSIS' });
    const token = 's'.repeat(48);
    const app = buildApp({ logger: false, serviceToken: token, recommendationService: service });
    t.after(() => app.close());
    const denied = await app.inject({ method: 'POST', url: '/internal/v1/recommendations/tags', payload: topic });
    assert.equal(denied.statusCode, 401);
});

test('custom difficulty passes through the mock generation pipeline', async () => {
    const service = createQuestionGenerationService(loadConfig({ NODE_ENV: 'test' }));
    const result = await service.generate({
        jobId: randomUUID(), requestId: randomUUID(), studyPrompt: '스택',
        difficulty: '커스텀', customDifficulty: '대학 입문 수준',
    });
    assert.equal(result.question.difficulty, '커스텀');
    assert.equal(result.question.prompt, '스택');
});
