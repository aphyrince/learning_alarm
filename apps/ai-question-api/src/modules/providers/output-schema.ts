import { z } from 'zod';
import { generatedQuestionShapeSchema } from '../generation/schemas.js';
import { questionReviewSchema } from '../generation/validation.js';

function compatibleSchema(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(compatibleSchema);
    if (value === null || typeof value !== 'object') return value;
    return Object.fromEntries(
        Object.entries(value)
            .filter(
                ([key]) =>
                    !['$schema', 'minLength', 'maxLength', 'minItems', 'maxItems'].includes(key),
            )
            .map(([key, child]) => [key, compatibleSchema(child)]),
    );
}

export function outputSchema(schema: z.ZodType): unknown {
    return compatibleSchema(z.toJSONSchema(schema, { target: 'draft-7', unrepresentable: 'any' }));
}

export const questionOutputSchema = outputSchema(generatedQuestionShapeSchema);
export const reviewOutputSchema = outputSchema(questionReviewSchema);
