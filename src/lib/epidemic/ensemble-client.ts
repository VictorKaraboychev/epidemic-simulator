/** Shares an ensemble's outbreaks between a few workers, each with its own copy of the network. */
import { ENSEMBLE_RUNS, type EnsembleRequest, type EnsembleRun } from "./ensemble";

/** Cores left for the page and the run on screen, and the most workers worth starting. */
const SPARE_CORES = 2;
const MAX_WORKERS = 6;
/** Networks this large take a lot of memory each, so fewer workers share them. */
const LARGE_NETWORK = 500_000;
const MAX_LARGE_WORKERS = 3;

const workersFor = (people: number) =>
    Math.max(1, Math.min(people >= LARGE_NETWORK ? MAX_LARGE_WORKERS : MAX_WORKERS, (navigator.hardwareConcurrency || SPARE_CORES + 1) - SPARE_CORES));

/** Starts the outbreaks; `onRun` hears each as it finishes, `onFail` if a worker can't go on. Returns a way to stop them. */
export const startEnsemble = (request: EnsembleRequest, onRun: (run: EnsembleRun) => void, onFail: () => void) => {
    const every = workersFor(request.config.population);
    let left = ENSEMBLE_RUNS;
    const stop = () => workers.forEach((worker) => worker.terminate());
    const workers = Array.from({ length: every }, (_, first) => {
        const worker = new Worker(new URL("./ensemble.worker.ts", import.meta.url), { type: "module" });
        worker.onmessage = (event: MessageEvent<EnsembleRun>) => {
            onRun(event.data);
            if (--left === 0) stop();
        };
        worker.onerror = () => {
            stop();
            onFail();
        };
        worker.postMessage({ request, runs: ENSEMBLE_RUNS, first, every });
        return worker;
    });
    return stop;
};
