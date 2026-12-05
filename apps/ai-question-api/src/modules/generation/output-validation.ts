import { z } from 'zod';
import {
    generatedQuestionShapeSchema,
    type GenerateQuestionRequest,
    type GeneratedQuestion,
} from './schemas.js';
import { questionReviewSchema, type QuestionReview } from './validation.js';

export type ValidationFailure =
    | { type: 'json_parse_error' }
    | { type: 'schema_validation_error'; issues: { path: string; code: string }[] }
    | { type: 'semantic_validation_error'; reason: string };

type ValidationResult<T> =
    | { success: true; value: T }
    | { success: false; failure: ValidationFailure };

function parse<T>(content: string, schema: z.ZodType<T>): ValidationResult<T> {
    let value: unknown;
    try {
        value = JSON.parse(content);
    } catch {
        return { success: false, failure: { type: 'json_parse_error' } };
    }
    const result = schema.safeParse(value);
    if (!result.success) {
        return {
            success: false,
            failure: {
                type: 'schema_validation_error',
                issues: result.error.issues.map((issue) => ({
                    path: issue.path.map(String).join('.'),
                    code: issue.code,
                })),
            },
        };
    }
    return { success: true, value: result.data };
}

export function validateQuestion(
    content: string,
    request: GenerateQuestionRequest,
): ValidationResult<GeneratedQuestion> {
    const result = parse(content, generatedQuestionShapeSchema);
    if (!result.success) return result;
    const question = result.value;
    if (new Set(question.selections).size !== question.selections.length) {
        return {
            success: false,
            failure: { type: 'semantic_validation_error', reason: 'duplicate_selections' },
        };
    }
    if (!question.selections.includes(question.answer)) {
        return {
            success: false,
            failure: { type: 'semantic_validation_error', reason: 'answer_not_in_selections' },
        };
    }
    if (question.prompt !== request.studyPrompt || question.difficulty !== request.difficulty) {
        return {
            success: false,
            failure: { type: 'semantic_validation_error', reason: 'request_mismatch' },
        };
    }
    return result;
}

export function validateReview(content: string): ValidationResult<QuestionReview> {
    return parse(content, questionReviewSchema);
}
