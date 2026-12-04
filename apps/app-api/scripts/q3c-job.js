export async function createClaimedTestJob(db, createRepository, createJob) {
    return db.transaction(async (tx) => {
        const repository = createRepository(tx);
        const jobId = await createJob(repository);
        const now = new Date();
        const job = await repository.claimNext(now, new Date(now.getTime() - 300000), jobId);
        if (!job || job.id !== jobId) throw new Error('Test job claim failed.');
        return job;
    });
}
