import { HttpError } from '../../lib/http-error.js';
import type { GenerateQuestionRequest } from './schemas.js';
import type { GenerationResult } from './pipeline.js';

export interface GenerationService {
    generate(input: GenerateQuestionRequest): Promise<GenerationResult>;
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
