import { z } from 'zod';

export const publicUserSchema = z.object({
    id: z.uuid(),
    name: z.string(),
    email: z.email().optional(),
    createdAt: z.date(),
});

export type PublicUser = z.infer<typeof publicUserSchema>;
