import type { AiQuestionConfig } from '../../config/env.js';
import { createProviders } from '../providers/index.js';
import { QuestionGenerationPipeline, type GenerationDiagnostic } from './pipeline.js';
import type { GenerationService } from './service.js';

export function createQuestionGenerationService(
    config: AiQuestionConfig,
    onDiagnostic?: (event: GenerationDiagnostic) => void,
): GenerationService {
    const providers = createProviders(config);
    const generatorName =
        config.AI_PROVIDER_MODE === 'mock' ? 'mock' : config.QUESTION_GENERATOR_PROVIDER;
    const generator = providers.find(
        (provider) => provider.name === generatorName,
    );
    if (!generator) {
        throw new Error('Configured question generator is unavailable.');
    }

    const validators =
        config.AI_PROVIDER_MODE === 'mock'
            ? [generator, generator]
            : providers.filter((provider) => provider.name !== generator.name);
    const pipeline = new QuestionGenerationPipeline({
        generator,
        validators,
        maxJobTokens: config.AI_MAX_JOB_TOKENS,
        maxConcurrentProviderCalls: config.AI_MAX_CONCURRENT_PROVIDER_CALLS,
        jobTimeoutMs: config.AI_JOB_TIMEOUT_MS,
        ...(onDiagnostic === undefined ? {} : { onDiagnostic }),
    });

    return {
        generate: (input) => pipeline.generate(input),
    };
}
