import { SUPERSPREADER_MIN_INFECTED, offspringCounts, outbreakSummary, superspreaders, topCasesShare } from "epidemic-engine/advanced";
import { describe, expect, it } from "vitest";
import { MAX_SUPERSPREADERS } from "./catalog";
import { type Frame, SimulationEngine } from "./engine";
import { DEFAULT_PARAMS, NETWORK_LAYOUTS } from "./simulation-config";

const FEATURES = { exposed: true, waning: false, superspreading: false, vaccination: false };

describe("SimulationEngine frames", () => {
    it("list exactly who changed since the frame before, so a view can skip everyone else", () => {
        const engine = new SimulationEngine();
        engine.configure({ seed: 5, layout: NETWORK_LAYOUTS[0], population: 2000, contacts: 6, contactVariation: false });
        let previous: Frame = engine.start({ runKey: "k", features: FEATURES, seed: 5, run: 0, indexCases: null, count: 5, vaccinated: 0 });
        for (let step = 0; step < 30; step++) {
            const frame = engine.step({ runKey: "k", params: DEFAULT_PARAMS, beta: 0.6, days: 2 })!;
            expect(frame.basedOn).toBe(previous.id);
            const expected = [...frame.states.keys()].filter(
                (person) => frame.states[person] !== previous.states[person] || frame.infectedBy[person] !== previous.infectedBy[person],
            );
            // Everyone who changed is listed (in the order they changed); anyone listed did change.
            expect([...frame.changed].sort((a, b) => a - b)).toEqual(expected);
            previous = frame;
        }
        expect(previous.everInfected).toBeGreaterThan(20);
        // The summary counted from the simulation's running offspring matches one counted from scratch.
        expect(previous.topCasesShare).toBe(topCasesShare(previous.states, previous.infectedBy));
        expect(previous.superspreaders).toEqual(superspreaders(offspringCounts(previous.infectedBy), { limit: MAX_SUPERSPREADERS }));
        expect(outbreakSummary(previous.states, offspringCounts(previous.infectedBy)).topCasesShare).toBe(previous.topCasesShare);
    });

    it("start over on a new network", () => {
        const engine = new SimulationEngine();
        engine.configure({ seed: 5, layout: NETWORK_LAYOUTS[0], population: 250, contacts: 4, contactVariation: false });
        engine.start({ runKey: "a", features: FEATURES, seed: 5, run: 0, indexCases: null, count: 1, vaccinated: 0 });
        engine.configure({ seed: 6, layout: NETWORK_LAYOUTS[0], population: 1000, contacts: 4, contactVariation: false });
        const frame = engine.start({ runKey: "b", features: FEATURES, seed: 6, run: 0, indexCases: null, count: 1, vaccinated: 0 });
        expect(frame.basedOn).toBe(-1);
        // A new run starts a fresh list too.
        const replay = engine.start({ runKey: "c", features: FEATURES, seed: 6, run: 1, indexCases: null, count: 1, vaccinated: 0 });
        expect(replay.basedOn).toBe(-1);
    });
});

describe("frames from a large network", () => {
    it("can each be handed to the page (transferred) even when the run summary is reused between them", () => {
        const engine = new SimulationEngine();
        engine.configure({ seed: 3, layout: NETWORK_LAYOUTS[0], population: 120_000, contacts: 4, contactVariation: false });
        const frames = [engine.start({ runKey: "k", features: FEATURES, seed: 3, run: 0, indexCases: null, count: 50, vaccinated: 0 })];
        for (let step = 0; step < 3; step++) frames.push(engine.step({ runKey: "k", params: DEFAULT_PARAMS, beta: 0.6, days: 1 })!);
        // As the worker posts them: every array transferred, so none may be shared with a later frame.
        for (const frame of frames)
            expect(() =>
                structuredClone(frame, {
                    transfer: [frame.states.buffer, frame.infectedBy.buffer, frame.shade.buffer, frame.superspreaders.buffer, frame.changed.buffer],
                }),
            ).not.toThrow();
    });
});

describe("superspreaders", () => {
    it("lists everyone who infected enough people, or only the biggest when there are too many", () => {
        const offspring = Int32Array.from([0, 5, 2, 9, 4, 5]);
        expect([...superspreaders(offspring)]).toEqual([1, 5, 3, 9, 5, 5]);
        const crowd = Int32Array.from({ length: 2000 }, (_, person) => SUPERSPREADER_MIN_INFECTED + (person % 50));
        const listed = superspreaders(crowd, { limit: MAX_SUPERSPREADERS });
        expect(listed.length / 2).toBeLessThanOrEqual(MAX_SUPERSPREADERS);
        const least = Math.min(...listed.filter((_, at) => at % 2 === 1));
        expect(crowd.filter((count) => count > least).length).toBeLessThanOrEqual(MAX_SUPERSPREADERS);
        expect(superspreaders(offspringCounts(Int32Array.from([-1, 0, 0])))).toHaveLength(0);
    });
});
