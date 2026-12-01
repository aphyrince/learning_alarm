import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { AppDatabase } from '../../db/client.js';
import { alarmRepeatDays, alarms } from '../../db/schema/alarms.js';
import type { AlarmInput, AlarmResponse, AlarmUpdate } from './schemas.js';

type AlarmRow = {
    id: string;
    userId: string;
    time: string;
    isEnabled: boolean;
    memo: string | null;
    studyPrompt: string;
    difficulty: '쉬움' | '보통' | '어려움';
    timezone: string;
    revision: number;
    createdAt: Date;
    updatedAt: Date;
};

type AlarmReader = Pick<AppDatabase, 'select'>;
type AlarmUpdateResult =
    | { status: 'updated'; alarm: AlarmResponse }
    | { status: 'not_found' }
    | { status: 'conflict' };

function toAlarm(row: AlarmRow, repeatDays: number[]): AlarmResponse {
    return {
        id: row.id,
        userId: row.userId,
        time: row.time.slice(0, 5),
        repeatDays,
        isEnabled: row.isEnabled,
        ...(row.memo === null ? {} : { memo: row.memo }),
        studyPrompt: row.studyPrompt,
        difficulty: row.difficulty,
        timezone: row.timezone,
        revision: row.revision,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
    };
}

async function getRepeatDays(db: AlarmReader, alarmIds: string[]) {
    if (alarmIds.length === 0) return new Map<string, number[]>();
    const rows = await db
        .select({ alarmId: alarmRepeatDays.alarmId, weekday: alarmRepeatDays.weekday })
        .from(alarmRepeatDays)
        .where(inArray(alarmRepeatDays.alarmId, alarmIds))
        .orderBy(asc(alarmRepeatDays.weekday));
    const daysByAlarm = new Map<string, number[]>();
    for (const row of rows) {
        const days = daysByAlarm.get(row.alarmId) ?? [];
        days.push(row.weekday);
        daysByAlarm.set(row.alarmId, days);
    }
    return daysByAlarm;
}

export function createAlarmRepository(db: AppDatabase) {
    return {
        async list(userId: string, limit: number, skip: number): Promise<AlarmResponse[]> {
            const rows = await db
                .select({
                    id: alarms.id,
                    userId: alarms.userId,
                    time: alarms.time,
                    isEnabled: alarms.isEnabled,
                    memo: alarms.memo,
                    studyPrompt: alarms.studyPrompt,
                    difficulty: alarms.difficulty,
                    timezone: alarms.timezone,
                    revision: alarms.revision,
                    createdAt: alarms.createdAt,
                    updatedAt: alarms.updatedAt,
                })
                .from(alarms)
                .where(and(eq(alarms.userId, userId), isNull(alarms.deletedAt)))
                .orderBy(asc(alarms.createdAt), asc(alarms.id))
                .limit(limit)
                .offset(skip);
            const daysByAlarm = await getRepeatDays(
                db,
                rows.map((row) => row.id),
            );
            return rows.map((row) => toAlarm(row, daysByAlarm.get(row.id) ?? []));
        },

        async getById(userId: string, alarmId: string): Promise<AlarmResponse | null> {
            const [row] = await db
                .select({
                    id: alarms.id,
                    userId: alarms.userId,
                    time: alarms.time,
                    isEnabled: alarms.isEnabled,
                    memo: alarms.memo,
                    studyPrompt: alarms.studyPrompt,
                    difficulty: alarms.difficulty,
                    timezone: alarms.timezone,
                    revision: alarms.revision,
                    createdAt: alarms.createdAt,
                    updatedAt: alarms.updatedAt,
                })
                .from(alarms)
                .where(
                    and(
                        eq(alarms.id, alarmId),
                        eq(alarms.userId, userId),
                        isNull(alarms.deletedAt),
                    ),
                )
                .limit(1);
            if (!row) return null;
            const daysByAlarm = await getRepeatDays(db, [row.id]);
            return toAlarm(row, daysByAlarm.get(row.id) ?? []);
        },

        async create(userId: string, input: AlarmInput): Promise<AlarmResponse> {
            return db.transaction(async (tx) => {
                const [row] = await tx
                    .insert(alarms)
                    .values({
                        userId,
                        time: input.time,
                        isEnabled: input.isEnabled,
                        memo: input.memo ?? null,
                        studyPrompt: input.studyPrompt,
                        difficulty: input.difficulty,
                    })
                    .returning({
                        id: alarms.id,
                        userId: alarms.userId,
                        time: alarms.time,
                        isEnabled: alarms.isEnabled,
                        memo: alarms.memo,
                        studyPrompt: alarms.studyPrompt,
                        difficulty: alarms.difficulty,
                        timezone: alarms.timezone,
                        revision: alarms.revision,
                        createdAt: alarms.createdAt,
                        updatedAt: alarms.updatedAt,
                    });
                if (!row) throw new Error('Alarm insert returned no row.');
                if (input.repeatDays.length > 0) {
                    await tx.insert(alarmRepeatDays).values(
                        input.repeatDays.map((weekday) => ({ alarmId: row.id, weekday })),
                    );
                }
                return toAlarm(row, input.repeatDays);
            });
        },

        async update(
            userId: string,
            alarmId: string,
            input: AlarmUpdate,
        ): Promise<AlarmUpdateResult> {
            return db.transaction(async (tx) => {
                const [current] = await tx
                    .select({ revision: alarms.revision })
                    .from(alarms)
                    .where(
                        and(
                            eq(alarms.id, alarmId),
                            eq(alarms.userId, userId),
                            isNull(alarms.deletedAt),
                        ),
                    )
                    .limit(1);
                if (!current) return { status: 'not_found' };
                if (input.revision !== undefined && input.revision !== current.revision) {
                    return { status: 'conflict' };
                }

                const {
                    repeatDays: nextRepeatDays,
                    revision: expectedRevision,
                    ...fields
                } = input;
                const set = {
                    ...fields,
                    revision: sql`${alarms.revision} + 1`,
                    updatedAt: new Date(),
                };
                const conditions = [
                    eq(alarms.id, alarmId),
                    eq(alarms.userId, userId),
                    isNull(alarms.deletedAt),
                ];
                if (expectedRevision !== undefined) {
                    conditions.push(eq(alarms.revision, expectedRevision));
                }
                const [row] = await tx
                    .update(alarms)
                    .set(set)
                    .where(and(...conditions))
                    .returning({
                        id: alarms.id,
                        userId: alarms.userId,
                        time: alarms.time,
                        isEnabled: alarms.isEnabled,
                        memo: alarms.memo,
                        studyPrompt: alarms.studyPrompt,
                        difficulty: alarms.difficulty,
                        timezone: alarms.timezone,
                        revision: alarms.revision,
                        createdAt: alarms.createdAt,
                        updatedAt: alarms.updatedAt,
                    });
                if (!row) return { status: 'conflict' };

                let repeatDays = (await getRepeatDays(tx, [alarmId])).get(alarmId) ?? [];
                if (nextRepeatDays !== undefined) {
                    await tx.delete(alarmRepeatDays).where(eq(alarmRepeatDays.alarmId, alarmId));
                    if (nextRepeatDays.length > 0) {
                        await tx.insert(alarmRepeatDays).values(
                            nextRepeatDays.map((weekday) => ({ alarmId, weekday })),
                        );
                    }
                    repeatDays = nextRepeatDays;
                }
                return { status: 'updated', alarm: toAlarm(row, repeatDays) };
            });
        },

        async softDelete(userId: string, alarmId: string, now: Date): Promise<boolean> {
            const [deleted] = await db
                .update(alarms)
                .set({
                    isEnabled: false,
                    deletedAt: now,
                    updatedAt: now,
                    revision: sql`${alarms.revision} + 1`,
                })
                .where(
                    and(
                        eq(alarms.id, alarmId),
                        eq(alarms.userId, userId),
                        isNull(alarms.deletedAt),
                    ),
                )
                .returning({ id: alarms.id });
            return deleted !== undefined;
        },
    };
}

export type AlarmRepository = ReturnType<typeof createAlarmRepository>;
