import { createHash } from 'node:crypto';
import { HttpError } from '../../lib/http-error.js';
import type { RecommendationAiClient } from './ai-client.js';
import type { RecommendationRepository } from './repository.js';
import type { RecommendationInput } from './schemas.js';

const levels = ['쉬움', '보통', '어려움'] as const;

export function createRecommendationService(options: {
    repository: RecommendationRepository;
    aiClient: RecommendationAiClient;
    jobTtlHours: number;
    now?: () => Date;
}) {
    return {
        async create(userId: string, input: RecommendationInput) {
            const { requestId, challengePercent = 0, ...topic } = input;
            const hash = createHash('sha256')
                .update(JSON.stringify(challengePercent === 0 ? topic : { ...topic, challengePercent }))
                .digest('hex');
            const existing = await options.repository.findByRequest(userId, requestId, hash);
            if (existing) return { recommendation: existing, created: false };
            const tags = await options.repository.findCachedTags(userId, hash)
                ?? await options.aiClient.tags(topic);
            let level = levels.findIndex((value) => value === topic.difficulty);
            if (level >= 0) {
                const results = await options.repository.recentResults(userId, tags);
                if (results.length >= 5) {
                    const correct = results.filter(Boolean).length;
                    if (correct * 100 >= results.length * 70) level = Math.min(level + 1, levels.length - 1);
                    else if (correct * 100 <= results.length * 40) level = Math.max(level - 1, 0);
                }
            }
            const baseDifficulty = level < 0 ? topic.difficulty : levels[level]!;
            const baseInput = { ...input, difficulty: baseDifficulty };
            const select = async (difficulty: RecommendationInput['difficulty']) => {
                const target = { ...topic, difficulty };
                const found = await options.repository.candidates(userId, { ...input, difficulty }, tags);
                const candidates: typeof found = [];
                for (const candidate of found) {
                    if (Buffer.byteLength(JSON.stringify({ ...target, candidates: [...candidates, candidate] }), 'utf8') <= 16000) {
                        candidates.push(candidate);
                    }
                }
                return candidates.length ? options.aiClient.match(target, candidates) : null;
            };
            const draw = createHash('sha256').update(`${userId}:${requestId}`).digest().readUInt32BE(0) / 0x100000000 * 100;
            let selectedDifficulty = baseDifficulty;
            let selected: string | null = null;
            if (level >= 0 && level < levels.length - 1 && draw < challengePercent) {
                const higher = levels[level + 1]!;
                selected = await select(higher);
                if (selected) selectedDifficulty = higher;
            }
            if (!selected) selected = await select(baseDifficulty);
            const now = (options.now ?? (() => new Date()))();
            const expiresAt = new Date(now.getTime() + options.jobTtlHours * 60 * 60 * 1000);
            for (let attempt = 0; attempt < 3; attempt += 1) {
                const result = await options.repository.create(userId, baseInput, hash, tags, selected, selectedDifficulty, expiresAt);
                if (result) return result;
                selectedDifficulty = baseDifficulty;
                selected = await select(baseDifficulty);
            }
            throw new HttpError(409, 'RECOMMENDATION_CONFLICT', 'Recommendation candidates changed. Please retry.');
        },
        async get(userId: string, id: string) {
            const result = await options.repository.findById(userId, id);
            if (!result) throw new HttpError(404, 'RECOMMENDATION_NOT_FOUND', 'Recommendation not found.');
            return result;
        },
    };
}
export type RecommendationService = ReturnType<typeof createRecommendationService>;
