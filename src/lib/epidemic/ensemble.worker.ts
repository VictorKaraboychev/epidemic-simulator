/// <reference lib="webworker" />
/** Runs a share of an ensemble's outbreaks (`first`, `first + every`…) and posts each as it finishes. */
import { SimulationEngine } from "./engine";
import { type EnsembleRequest, runOutbreak } from "./ensemble";

self.onmessage = ({ data }: MessageEvent<{ request: EnsembleRequest; runs: number; first: number; every: number }>) => {
    const engine = new SimulationEngine();
    engine.prepare(data.request.config);
    for (let run = data.first; run < data.runs; run += data.every) {
        const result = runOutbreak(engine, data.request, run);
        self.postMessage(result, [result.infected.buffer as ArrayBuffer]);
    }
};
