/// <reference lib="webworker" />
/** Runs a `SimulationEngine` off the main thread. Messages: `{ id, method, args }` → `{ id, result }` or `{ id, error }`. */
import { type Frame, type NetworkInfo, SimulationEngine } from "./engine";

const engine = new SimulationEngine();

/** Networks' and frames' arrays are made for the page: hand them over instead of copying them. */
const handedOver = (method: string, result: unknown): Transferable[] => {
    if (method === "configure") {
        const { x, y, r, links, distant } = result as NetworkInfo;
        return [x.buffer, y.buffer, r.buffer, links.buffer, distant.buffer] as ArrayBuffer[];
    }
    if (!result || (method !== "start" && method !== "step")) return [];
    const { states, infectedBy, shade, superspreaders, changed } = result as Frame;
    return [states.buffer, infectedBy.buffer, shade.buffer, superspreaders.buffer, changed.buffer] as ArrayBuffer[];
};

self.onmessage = (event: MessageEvent<{ id: number; method: "configure" | "start" | "step" | "measureGrowth"; args: unknown }>) => {
    const { id, method, args } = event.data;
    try {
        const result = (engine[method] as (args: unknown) => unknown)(args);
        self.postMessage({ id, result }, handedOver(method, result));
    } catch (error) {
        self.postMessage({ id, error: String(error) });
    }
};
