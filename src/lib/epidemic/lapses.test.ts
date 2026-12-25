import {
    type CompiledModel,
    Pathogen,
    advanceEpidemic,
    compileModel,
    createChangeLog,
    createEpidemic,
    effectiveCounts,
    logChange,
    ratesFor,
    seededRandom,
    seirdModel,
    takeChanges,
} from "epidemic-engine/advanced";
import { describe, expect, it } from "vitest";
import { buildSimulationPopulation } from "./catalog";
import { type Frame, SimulationEngine } from "./engine";
import { LapseTracker } from "./lapses";
import { DEFAULT_PARAMS, NETWORK_LAYOUTS, type SimulationParams, diseaseParams, modelParams } from "./simulation-config";

const FEATURES = { exposed: true, waning: true, superspreading: false, vaccination: true };
const SHADE = 208;
const PEOPLE = 1500;
const PARAMS: SimulationParams = {
    ...DEFAULT_PARAMS,
    ...diseaseParams(Pathogen.Rsv, Pathogen.Rsv.populations.groups[0].id),
    immunityDelay: 10,
    immunityHalfLife: 40,
    vaccineEfficacy: 0.8,
    vaccineHalfLife: 60,
};
const CONFIG = { seed: 7, layout: NETWORK_LAYOUTS[0], population: PEOPLE, contacts: 6, contactVariation: false };

describe("lapsed protection", () => {
    it("matches checking everyone every day, through reinfections and changes to how fast it wanes", () => {
        const model = seirdModel(FEATURES);
        const compiled = compileModel(model) as CompiledModel;
        const { network } = buildSimulationPopulation(CONFIG);
        const random = seededRandom(3);
        const vaccinated = Array.from({ length: 600 }, (_, k) => k + 100);
        const state = createEpidemic(model, network, [0, 1, 2, 3, 4], vaccinated, random);
        let rates = ratesFor(model, modelParams(PARAMS, 0.3));
        const log = createChangeLog(PEOPLE);
        const flipped = createChangeLog(PEOPLE);
        const tracker = new LapseTracker(compiled, state, rates.susceptibilityByDay, SHADE, (person) => logChange(flipped, person));

        /** Everyone's shade, worked out from scratch. */
        const shades = () =>
            Uint8Array.from(state.states, (compartment, person) => {
                const table = rates.susceptibilityByDay[compartment];
                return table && table[Math.min(table.length - 1, state.day - state.entered[person])] >= state.threshold[person] ? SHADE : 0;
            });
        const matches = () => {
            expect(tracker.shade).toEqual(shades());
            expect(tracker.effectiveCounts()).toEqual(effectiveCounts(compiled, state, rates));
        };

        matches();
        // Vaccine failures are unprotected from the start.
        expect(tracker.shade.some(Boolean)).toBe(true);
        let before = tracker.shade.slice();
        takeChanges(flipped);
        for (let day = 1; day <= 250; day++) {
            if (day === 80 || day === 160) {
                rates = ratesFor(model, modelParams({ ...PARAMS, immunityHalfLife: day === 80 ? 400 : 15, vaccineHalfLife: day === 80 ? 500 : 30 }, 0.3));
                tracker.setTables(rates.susceptibilityByDay);
                matches();
            }
            advanceEpidemic(model, network, state, rates, random, log);
            tracker.advance(takeChanges(log));
            matches();
            // Everyone whose shade changed was reported.
            const reported = new Set(takeChanges(flipped));
            before.forEach((shade, person) => shade !== tracker.shade[person] && expect(reported.has(person)).toBe(true));
            before = tracker.shade.slice();
        }
        expect(state.everInfectedCount).toBeGreaterThan(PEOPLE / 4);
    });

    it("reaches the view: each frame lists everyone whose compartment, infector or shade changed", () => {
        const engine = new SimulationEngine();
        engine.configure(CONFIG);
        const request = { runKey: "k", params: PARAMS, beta: 0.3 };
        let previous: Frame = engine.start({ ...request, features: FEATURES, seed: 7, run: 0, indexCases: null, count: 5, vaccinated: 600 });
        let faded = 0;
        for (let step = 0; step < 40; step++) {
            const frame: Frame = engine.step({ ...request, days: 3 })!;
            const listed = new Set(frame.changed);
            for (let person = 0; person < PEOPLE; person++) {
                const moved = frame.states[person] !== previous.states[person] || frame.infectedBy[person] !== previous.infectedBy[person];
                if (frame.shade[person] !== previous.shade[person]) faded++;
                else if (!moved) continue;
                expect(listed.has(person)).toBe(true);
            }
            expect(frame.counts.reduce((sum, count) => sum + count, 0)).toBe(PEOPLE);
            previous = frame;
        }
        expect(faded).toBeGreaterThan(100);
    });
});
