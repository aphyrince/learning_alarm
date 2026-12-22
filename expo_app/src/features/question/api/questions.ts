import { authorizedRequest } from '@/lib/api/authorizedRequest';
import type Question from '../types/Question';
import { parseQuestions } from './schemas';

export async function getQuestions(limit = 50, skip = 0): Promise<Question[]> {
    const response = await authorizedRequest(`/questions?limit=${limit}&skip=${skip}`);

    return parseQuestions(await response.json());
}
