/**
 * Talks to a `SimulationEngine`: in a Web Worker where the browser has them, otherwise (tests, old browsers) on
 * this thread behind the same asynchronous interface. Calls are answered in order.
 */
import type { EarlyGrowth } from "epidemic-engine/advanced";
import type { NetworkConfig } from "./catalog";
import { type Frame, type GrowthRequest, type NetworkInfo, SimulationEngine, type StartRequest, type StepRequest } from "./engine";

export interface EngineClient {
    configure(config: NetworkConfig): Promise<NetworkInfo>;
    start(request: StartRequest): Promise<Frame>;
    step(request: StepRequest): Promise<Frame | null>;
    measureGrowth(request: GrowthRequest): Promise<EarlyGrowth | null>;
    dispose(): void;
}

const inlineClient = (): EngineClient => {
    const engine = new SimulationEngine();
    return {
        configure: async (config) => engine.configure(config),
        start: async (request) => engine.start(request),
        step: async (request) => engine.step(request),
        measureGrowth: async (request) => engine.measureGrowth(request),
        dispose: () => {},
    };
};

/**
 * The worker starts on the first call and again after `dispose()`, so a client survives React's development-mode
 * double mount (effects run, clean up, and run again). A fresh worker has no network; the hook re-sends it.
 */
const workerClient = (): EngineClient => {
    let worker: Worker | null = null;
    const pending = new Map<number, { resolve: (value: never) => void; reject: (error: Error) => void }>();
    let nextId = 0;
    const ensureWorker = () => {
        if (worker) return worker;
        worker = new Worker(new URL("./engine.worker.ts", import.meta.url), { type: "module" });
        worker.onmessage = (event: MessageEvent<{ id: number; result?: unknown; error?: string }>) => {
            const call = pending.get(event.data.id);
            if (!call) return;
            pending.delete(event.data.id);
            if (event.data.error !== undefined) call.reject(new Error(event.data.error));
            else call.resolve(event.data.result as never);
        };
        return worker;
    };
    const call = <T>(method: string, args: unknown) =>
        new Promise<T>((resolve, reject) => {
            const id = nextId++;
            pending.set(id, { resolve: resolve as (value: never) => void, reject });
            ensureWorker().postMessage({ id, method, args });
        });
    return {
        configure: (config) => call("configure", config),
        start: (request) => call("start", request),
        step: (request) => call("step", request),
        measureGrowth: (request) => call("measureGrowth", request),
        dispose: () => {
            worker?.terminate();
            worker = null;
            // Calls to the old worker will never be answered; their callers have already moved on.
            pending.clear();
        },
    };
};

export const createEngineClient = (): EngineClient => (typeof Worker === "undefined" ? inlineClient() : workerClient());
