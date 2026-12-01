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
const defaultReview = {
    correctness: 'pass',
    answerAlignment: 'pass',
    ambiguity: 'pass',
    difficultyFit: 'pass',
    explanationCorrectness: 'pass',
    verdict: 'pass',
    reasonCodes: [],
};

export function createMockProvider(
    result?: ProviderResult,
): QuestionProvider {
    const defaultResult: ProviderResult = {
        content: JSON.stringify(defaultQuestion),
        usage: { inputTokens: 0, outputTokens: 0 },
    };
    const reviewResult: ProviderResult = {
        content: JSON.stringify(defaultReview),
        usage: { inputTokens: 0, outputTokens: 0 },
    };
    return {
        name: 'mock',
        async complete(prompt: string, _userPrompt: string, signal?: AbortSignal) {
            if (signal?.aborted) {
                throw new DOMException('The operation was aborted.', 'AbortError');
            }
            return prompt.startsWith('Evaluate') ? reviewResult : (result ?? defaultResult);
        },
        async generate(input: GenerateQuestionRequest, signal?: AbortSignal) {
            if (signal?.aborted) {
                throw new DOMException('The operation was aborted.', 'AbortError');
            }
            if (result) return result;
            return {
                content: JSON.stringify({
                    ...defaultQuestion,
                    topic: input.studyPrompt.slice(0, 100),
                    prompt: input.studyPrompt,
                    difficulty: input.difficulty,
                }),
                usage: { inputTokens: 0, outputTokens: 0 },
            };
        },
    };
}
