/// <reference lib="webworker" />
/** Runs a `SimulationEngine` off the main thread. Messages: `{ id, method, args }` → `{ id, result }` or `{ id, error }`. */
import { type Frame, SimulationEngine } from "./engine";

const engine = new SimulationEngine();

self.onmessage = (event: MessageEvent<{ id: number; method: "configure" | "start" | "step" | "measureGrowth"; args: unknown }>) => {
    const { id, method, args } = event.data;
    try {
        const result = (engine[method] as (args: unknown) => unknown)(args);
        // Frames' arrays are fresh copies: hand them over instead of copying them again.
        const frame = result && (method === "start" || method === "step") ? (result as Frame) : null;
        self.postMessage(
            { id, result },
            frame ? [frame.states.buffer, frame.infectedBy.buffer, frame.shade.buffer, frame.superspreaders.buffer, frame.changed.buffer] : [],
        );
    } catch (error) {
        self.postMessage({ id, error: String(error) });
    }
};
