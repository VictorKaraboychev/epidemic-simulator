import { PathogenId } from "epidemic-engine/advanced";
import { describe, expect, it } from "vitest";
import { SimulationEngine } from "./engine";
import { type SimulationAction, type SimulationState, initialState, networkConfigOf, runKeyOf, simulationReducer } from "./machine";
import { NETWORK_LAYOUTS, effectiveFeatures, resolveSetup } from "./simulation-config";

/** Drives the reducer with a real (inline) engine, the way the hook does. */
const harness = (startPaused = true, setup = {}) => {
    const engine = new SimulationEngine();
    let state = initialState(resolveSetup({ seed: 24680, ...setup }, startPaused), startPaused);
    const dispatch = (action: SimulationAction) => (state = simulationReducer(state, action));
    const config = () => networkConfigOf(state.setup, NETWORK_LAYOUTS[0]);
    /** Builds the network and starts the run if the setup needs new ones. */
    const sync = () => {
        const runKey = runKeyOf(state, config());
        if (state.network?.key !== runKey.split("|")[0]) dispatch({ type: "networkBuilt", network: engine.configure(config()) });
        if (state.run?.frame.runKey !== runKey) {
            const { seed, run, indexCases, params } = state.setup;
            dispatch({
                type: "runStarted",
                frame: engine.start({ runKey, features: effectiveFeatures(state.setup), seed, run, indexCases, count: params.initialCases, vaccinated: 0 }),
            });
        }
    };
    const tick = (days = 1) => {
        const frame = engine.step({ runKey: state.run!.frame.runKey, params: state.setup.params, beta: 0.5, days });
        if (frame) dispatch({ type: "dayStepped", frame });
    };
    sync();
    return {
        get state(): SimulationState {
            return state;
        },
        dispatch,
        sync,
        tick,
    };
};

describe("simulation state machine", () => {
    it("plays one of many outbreaks from the start, without taking its initial infected as picked by hand", () => {
        const sim = harness(true, { autoRun: true });
        expect(sim.state.casesPicked).toBe(false);
        sim.dispatch({ type: "watchRun", run: 7, indexCases: [12] });
        sim.sync();
        expect(sim.state.setup).toMatchObject({ run: 7, indexCases: [12], autoRun: false });
        expect(sim.state).toMatchObject({ phase: "running", casesPicked: false });
        expect(sim.state.run?.frame).toMatchObject({ day: 0, indexCases: [12] });
        // The same one again starts over.
        sim.tick(3);
        sim.dispatch({ type: "watchRun", run: 7, indexCases: [12] });
        sim.sync();
        expect(sim.state.run?.frame.day).toBe(0);
        expect(sim.state.phase).toBe("running");
    });

    it("remembers a hand-picked start until the initial infected are drawn again", () => {
        const sim = harness();
        sim.dispatch({ type: "toggleIndexCase", node: 40 });
        expect(sim.state.casesPicked).toBe(true);
        sim.dispatch({ type: "newNetwork", seed: 13579 });
        expect(sim.state).toMatchObject({ casesPicked: false, setup: { indexCases: null } });
        expect(harness(true, { indexCases: [3, 9] }).state.casesPicked).toBe(true);
    });

    it("picks up again after the engine fails: a run that was playing restarts, a paused one waits", () => {
        for (const playing of [true, false]) {
            const sim = harness();
            sim.dispatch({ type: "togglePlay" });
            sim.tick(3);
            if (!playing) sim.dispatch({ type: "togglePlay" });
            sim.dispatch({ type: "engineFailed" });
            expect(sim.state).toMatchObject({ failed: true, network: null, run: null });
            sim.dispatch({ type: "retry" });
            expect(sim.state).toMatchObject({ failed: false, retries: 1 });
            sim.sync();
            expect(sim.state.run?.frame.day).toBe(0);
            expect(sim.state.phase).toBe(playing ? "running" : "setup");
        }
    });

    it("starts in setup when paused, and plays straight away otherwise", () => {
        expect(harness(true).state.phase).toBe("setup");
        expect(harness(false).state.phase).toBe("running");
    });

    it("plays, pauses, and finishes when the outbreak ends", () => {
        const sim = harness(true, { autoRun: false });
        sim.dispatch({ type: "togglePlay" });
        expect(sim.state.phase).toBe("running");
        sim.tick();
        sim.dispatch({ type: "togglePlay" });
        expect(sim.state.phase).toBe("paused");
        sim.dispatch({ type: "togglePlay" });
        while (sim.state.phase === "running") sim.tick(5);
        expect(sim.state.phase).toBe("finished");
        expect(sim.state.run!.history.length).toBe(sim.state.run!.frame.day + 1);
    });

    it("with auto run, waits between runs, then plays a new seed", () => {
        const sim = harness(false, { autoRun: true });
        while (sim.state.phase === "running") sim.tick(5);
        expect(sim.state.phase).toBe("intermission");
        sim.dispatch({ type: "nextRun", seed: 13579 });
        sim.sync();
        expect(sim.state.setup.seed).toBe(13579);
        expect(sim.state.phase).toBe("running");
    });

    it("replays a finished run from the same people with new luck, and Reset waits in setup", () => {
        const sim = harness(true, { autoRun: false });
        const firstCases = sim.state.run!.frame.indexCases;
        sim.dispatch({ type: "togglePlay" });
        while (sim.state.phase === "running") sim.tick(5);
        sim.dispatch({ type: "togglePlay" });
        sim.sync();
        expect(sim.state.setup.run).toBe(1);
        expect(sim.state.phase).toBe("running");
        expect(sim.state.run!.frame.indexCases).toEqual(firstCases);
        sim.dispatch({ type: "reset" });
        sim.sync();
        expect(sim.state).toMatchObject({ phase: "setup", setup: { run: 2 } });
    });

    it("lets people be picked only during setup, up to the maximum", () => {
        const sim = harness(true);
        const before = sim.state.run!.frame.indexCases;
        sim.dispatch({ type: "toggleIndexCase", node: 99 });
        sim.sync();
        expect(sim.state.run!.frame.indexCases.includes(99)).toBe(!before.includes(99));
        expect(sim.state.setup.params.initialCases).toBe(sim.state.run!.frame.indexCases.length);
        sim.dispatch({ type: "togglePlay" });
        const during = sim.state;
        sim.dispatch({ type: "toggleIndexCase", node: 5 });
        expect(sim.state).toBe(during);
    });

    it("leaves a preset when one of its parameters is changed by hand, without restarting the run", () => {
        const sim = harness(true);
        const runKey = sim.state.run!.frame.runKey;
        sim.dispatch({ type: "setParam", key: "ifr", value: 0.2 });
        expect(sim.state.setup.presetId).toBeNull();
        expect(sim.state.setup.params.beta).toBeGreaterThan(0);
        expect(runKeyOf(sim.state, networkConfigOf(sim.state.setup, NETWORK_LAYOUTS[0]))).toBe(runKey);
    });

    it("restarts the run, paused, for a new preset or population", () => {
        const sim = harness(false);
        sim.dispatch({ type: "choosePreset", id: PathogenId.Measles });
        sim.sync();
        expect(sim.state.phase).toBe("setup");
        expect(sim.state.restarts).toBe(1);
    });

    it("ignores days from a run that has been replaced", () => {
        const sim = harness(false);
        const stale = { ...sim.state.run!.frame, runKey: "old", day: 5, days: [] };
        const before = sim.state;
        sim.dispatch({ type: "dayStepped", frame: stale });
        expect(sim.state).toBe(before);
    });
});
