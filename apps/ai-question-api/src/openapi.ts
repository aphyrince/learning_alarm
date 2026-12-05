import { z } from 'zod';
import {
    generateQuestionRequestSchema,
    generatedQuestionSchema,
} from './modules/generation/schemas.js';
import { questionReviewSchema } from './modules/generation/validation.js';
import { matchRequestSchema, tagRequestSchema } from './modules/generation/recommendation.js';

const schema = (value: z.ZodType) => z.toJSONSchema(value, { target: 'openapi-3.0' });

export const openApiDocument = {
    openapi: '3.0.3',
    info: {
        title: 'Learning Alarm AI Question API',
        version: '1.0.0',
        description:
            'Private server-to-server API. Generation output is structured and passes two independent provider reviews before it is returned.',
    },
    servers: [{ url: '/' }],
    components: {
        securitySchemes: {
            serviceToken: { type: 'apiKey', in: 'header', name: 'x-service-token' },
        },
        schemas: {
            GenerateQuestionRequest: schema(generateQuestionRequestSchema),
            GeneratedQuestion: schema(generatedQuestionSchema),
            QuestionReview: schema(questionReviewSchema),
            RecommendationTagsRequest: schema(tagRequestSchema),
            RecommendationMatchRequest: schema(matchRequestSchema),
            GenerationResponse: {
                type: 'object',
                required: ['jobId', 'question', 'generationAttempts', 'providerUsage'],
                properties: {
                    jobId: { type: 'string', format: 'uuid' },
                    question: { $ref: '#/components/schemas/GeneratedQuestion' },
                    generationAttempts: { type: 'integer', minimum: 1, maximum: 2 },
                    providerUsage: {
                        type: 'array',
                        items: {
                            type: 'object',
                            required: ['provider', 'role', 'inputTokens', 'outputTokens'],
                            properties: {
                                provider: {
                                    type: 'string',
                                    enum: ['openai', 'anthropic', 'gemini', 'mock'],
                                },
                                role: { type: 'string', enum: ['generator', 'validator'] },
                                inputTokens: { type: 'integer', minimum: 0 },
                                outputTokens: { type: 'integer', minimum: 0 },
                            },
                        },
                    },
                },
            },
        },
    },
    paths: {
        '/health': {
            get: {
                summary: 'Check process liveness',
                responses: { '200': { description: 'Process is alive.' } },
            },
        },
        '/ready': {
            get: {
                summary: 'Check process readiness',
                responses: { '200': { description: 'Process is ready.' } },
            },
        },
        '/internal/v1/recommendations/tags': {
            post: {
                summary: 'Infer topic tags for recommendation search',
                security: [{ serviceToken: [] }],
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/RecommendationTagsRequest' },
                        },
                    },
                },
                responses: {
                    '200': {
                        description: 'One to five topic tags.',
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    required: ['tags'],
                                    properties: {
                                        tags: {
                                            type: 'array',
                                            items: { type: 'string' },
                                            minItems: 1,
                                            maxItems: 5,
                                        },
                                    },
                                },
                            },
                        },
                    },
                    '400': { description: 'Invalid input.' },
                    '401': { description: 'Invalid service token.' },
                    '502': { description: 'Invalid analysis response.' },
                },
            },
        },
        '/internal/v1/recommendations/match': {
            post: {
                summary: 'Select a suitable question from the supplied candidates',
                security: [{ serviceToken: [] }],
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/RecommendationMatchRequest' },
                        },
                    },
                },
                responses: {
                    '200': {
                        description: 'Selected candidate UUID, or an empty string when none fits.',
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    required: ['questionId'],
                                    properties: { questionId: { type: 'string' } },
                                },
                            },
                        },
                    },
                    '400': { description: 'Invalid input.' },
                    '401': { description: 'Invalid service token.' },
                    '502': { description: 'Invalid analysis response.' },
                },
            },
        },
        '/internal/v1/questions/generate': {
            post: {
                summary: 'Generate and independently validate one study question',
                security: [{ serviceToken: [] }],
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/GenerateQuestionRequest' },
                        },
                    },
                },
                responses: {
                    '200': {
                        description:
                            'Structured question passed both independent validator reviews.',
                        content: {
                            'application/json': {
                                schema: { $ref: '#/components/schemas/GenerationResponse' },
                            },
                        },
                    },
                    '400': { description: 'Invalid generation request.' },
                    '401': { description: 'Missing or invalid service token.' },
                    '422': { description: 'Question failed independent validation.' },
                    '502': { description: 'Provider or validation response was invalid.' },
                    '503': {
                        description:
                            'Provider unavailable or service authentication is not configured.',
                    },
                    '504': { description: 'Generation deadline exceeded.' },
                },
            },
        },
    },
};
