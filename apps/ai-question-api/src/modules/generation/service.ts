import { HttpError } from '../../lib/http-error.js';
import type { GenerateQuestionRequest, GeneratedQuestion } from './schemas.js';

export interface GenerationService {
    generate(input: GenerateQuestionRequest): Promise<GeneratedQuestion>;
}

export function createUnavailableGenerationService(): GenerationService {
    return {
        async generate() {
            throw new HttpError(
                503,
                'GENERATION_UNAVAILABLE',
                'Question generation is not configured.',
            );
        },
    };
}
