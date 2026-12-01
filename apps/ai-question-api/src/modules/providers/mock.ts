import type { GenerateQuestionRequest } from '../generation/schemas.js';
import type { QuestionProvider, ProviderResult } from './provider.js';

const defaultQuestion = {
    topic: 'Mock study topic',
    prompt: 'Mock prompt',
    question: 'Which option is the mock answer?',
    selections: ['Mock answer', 'Other option'],
    answer: 'Mock answer',
    explanation: 'The mock provider returns a fixed valid result for local development.',
    difficulty: '보통',
};

export function createMockProvider(
    result: ProviderResult = {
        content: JSON.stringify(defaultQuestion),
        usage: { inputTokens: 0, outputTokens: 0 },
    },
): QuestionProvider {
    return {
        name: 'mock',
        async generate(_input: GenerateQuestionRequest, signal?: AbortSignal) {
            if (signal?.aborted) {
                throw new DOMException('The operation was aborted.', 'AbortError');
            }
            return result;
        },
    };
}
