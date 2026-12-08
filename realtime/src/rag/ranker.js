import { Worker } from 'node:worker_threads';

export function createRanker(path) {
    let worker,
        sequence = 0;
    const pending = new Map();
    function open() {
        const thread = new Worker(new URL('./ranking-worker.js', import.meta.url), {
            workerData: path,
            execArgv: [],
        });
        thread.on('message', ({ id, ids, error }) => {
            const request = pending.get(id);
            if (!request) return;
            pending.delete(id);
            if (error) request.reject(new Error(error));
            else request.resolve(ids);
            if (!pending.size) thread.unref();
        });
        function stopped(error) {
            if (worker !== thread) return;
            worker = null;
            for (const { reject } of pending.values()) reject(error);
            pending.clear();
        }
        thread.on('error', stopped);
        thread.on('exit', () => stopped(new Error('Поток поиска остановился')));
        return thread;
    }
    return function rank(snapshot, query, filters, k) {
        worker ??= open();
        worker.ref();
        const id = ++sequence;
        return new Promise((resolve, reject) => {
            pending.set(id, { resolve, reject });
            worker.postMessage({ id, gen: snapshot.id, since: snapshot.since, query, filters, k });
        });
    };
}
