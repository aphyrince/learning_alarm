import type { ProcessedGenerationJob } from './service.js';

export function startLocalWorker(
    processNext: () => Promise<ProcessedGenerationJob | null>,
    reportError: (error: unknown) => void,
    intervalMs = 3000,
) {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let running: Promise<void> = Promise.resolve();

    const run = () => {
        running = (async () => {
            try {
                await processNext();
            } catch (error) {
                reportError(error);
            } finally {
                if (!stopped) timer = setTimeout(run, intervalMs);
            }
        })();
    };
    run();

    return async () => {
        stopped = true;
        if (timer) clearTimeout(timer);
        await running;
    };
}
