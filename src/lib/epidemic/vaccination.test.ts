import { Group, Pathogen, compileModel, deterministicCurve, seirdModel } from "epidemic-engine/advanced";
import { describe, expect, it } from "vitest";
import { SimulationEngine } from "./engine";
import { DEFAULT_PARAMS, NETWORK_LAYOUTS, PARAMETERS, diseaseParams, halfLifeOf, modelParams } from "./simulation-config";

const VACCINATED = seirdModel({ exposed: false, waning: false, vaccination: true });
const V = compileModel(VACCINATED).indexOf.v;

describe("vaccination", () => {
    it("reads a half-life slider's end as lifelong: protection that never wanes", () => {
        expect(halfLifeOf(PARAMETERS.vaccineHalfLife.max, "vaccineHalfLife")).toBe(Infinity);
        expect(halfLifeOf(PARAMETERS.immunityHalfLife.max, "immunityHalfLife")).toBe(Infinity);
        expect(halfLifeOf(400, "vaccineHalfLife")).toBe(400);
        const params = modelParams({ ...DEFAULT_PARAMS, vaccineEfficacy: 0.9, vaccineHalfLife: PARAMETERS.vaccineHalfLife.max }, 0.3);
        const lifelong = VACCINATED.compartments[V].susceptibilityAfter!(params);
        expect(lifelong(0)).toBeCloseTo(0.1, 12);
        expect(lifelong(100_000)).toBeCloseTo(0.1, 12);
    });

    it("keeps the published efficacy however intense the exposure (all-or-nothing, not a per-day discount)", () => {
        // Near-certain daily transmission, as for very contagious presets: a 90%-effective vaccine still protects ≈ 90%.
        for (const beta of [0.3, 0.95]) {
            const engine = new SimulationEngine();
            engine.configure({ seed: 3, layout: NETWORK_LAYOUTS[0], population: 2000, contacts: 8, contactVariation: false });
            const features = { exposed: false, waning: false, superspreading: false, vaccination: true };
            const start = engine.start({ runKey: "k", features, seed: 3, run: 0, indexCases: null, count: 5, vaccinated: 1000 });
            const vaccinated = [...start.states.keys()].filter((person) => start.states[person] === V);
            const params = { ...DEFAULT_PARAMS, contacts: 8, ifr: 0, vaccineEfficacy: 0.9, vaccineHalfLife: PARAMETERS.vaccineHalfLife.max };
            const end = engine.step({ runKey: "k", params, beta, days: 500 })!;
            const infected = vaccinated.filter((person) => end.states[person] !== V).length / vaccinated.length;
            expect(infected, `β ${beta}`).toBeLessThan(0.14);
        }
    });

    it("shrinks the outbreak, in the simulation and the theory alike", () => {
        const run = (vaccinated: number) => {
            const engine = new SimulationEngine();
            engine.configure({ seed: 11, layout: NETWORK_LAYOUTS[0], population: 1000, contacts: 6, contactVariation: false });
            const features = { exposed: false, waning: false, superspreading: false, vaccination: true };
            engine.start({ runKey: "k", features, seed: 11, run: 0, indexCases: null, count: 3, vaccinated });
            const params = { ...DEFAULT_PARAMS, contacts: 6, ifr: 0, vaccineEfficacy: 0.95, vaccineHalfLife: PARAMETERS.vaccineHalfLife.max };
            return engine.step({ runKey: "k", params, beta: 0.5, days: 400 })!.everInfected;
        };
        expect(run(800)).toBeLessThan(run(0) / 3);

        const params = modelParams({ ...DEFAULT_PARAMS, ifr: 0, vaccineEfficacy: 0.95, vaccineHalfLife: 11000 }, 0.5);
        const finalSusceptible = (vaccinated: number) => deterministicCurve(VACCINATED, params, 3, 1000, 3, 400, vaccinated).series[0][400];
        const ever = (vaccinated: number) => 1000 - vaccinated - finalSusceptible(vaccinated);
        expect(ever(800)).toBeLessThan(ever(0) / 3);

        // Theory, all-or-nothing too: with overwhelming spread, only the vaccine failures (5%) are infected.
        const overwhelming = deterministicCurve(VACCINATED, params, 40, 1000, 3, 200, 500).series[V][200];
        expect(overwhelming).toBeCloseTo(500 * 0.95, -1);
    });

    it("counts who can still be infected, for Rₑ: not the protected vaccinated, but vaccine failures", () => {
        const engine = new SimulationEngine();
        engine.configure({ seed: 5, layout: NETWORK_LAYOUTS[0], population: 1000, contacts: 6, contactVariation: false });
        const features = { exposed: false, waning: false, superspreading: false, vaccination: true };
        engine.start({ runKey: "k", features, seed: 5, run: 0, indexCases: null, count: 2, vaccinated: 600 });
        const params = { ...DEFAULT_PARAMS, contacts: 6, vaccineEfficacy: 0.75, vaccineHalfLife: PARAMETERS.vaccineHalfLife.max };
        const frame = engine.step({ runKey: "k", params, beta: 0.05, days: 0 })!;
        // 398 unvaccinated susceptible + about a quarter of the 600 vaccinated.
        expect(frame.susceptible).toBeGreaterThan(398 + 600 * 0.25 - 40);
        expect(frame.susceptible).toBeLessThan(398 + 600 * 0.25 + 40);
    });

    it("counts only the protected as vaccinated: the rest are susceptible, in the simulation and the theory", () => {
        const engine = new SimulationEngine();
        engine.configure({ seed: 9, layout: NETWORK_LAYOUTS[0], population: 1000, contacts: 6, contactVariation: false });
        const features = { exposed: false, waning: false, superspreading: false, vaccination: true };
        const params = { ...DEFAULT_PARAMS, contacts: 6, vaccineEfficacy: 0.5, vaccineHalfLife: PARAMETERS.vaccineHalfLife.max };
        const frame = engine.start({ runKey: "k", features, seed: 9, run: 0, indexCases: null, count: 1, vaccinated: 600, params, beta: 0.1 });
        // 600 vaccinated × 50% efficacy ≈ 300 protected; everyone else, vaccine failures included, is susceptible.
        expect(Math.abs(frame.counts[V] - 300)).toBeLessThan(40);
        expect(frame.counts[0]).toBe(1000 - 1 - frame.counts[V]);
        expect(frame.counts.reduce((sum, count) => sum + count, 0)).toBe(1000);
        expect(frame.susceptible).toBe(frame.counts[0]);

        const theory = deterministicCurve(VACCINATED, modelParams(params, 0.1), 2, 1000, 1, 10, 600);
        expect(theory.series[V][0]).toBeCloseTo(300, 6);
        expect(theory.series[0][0]).toBeCloseTo(699, 6);
    });

    it("makes breakthrough infections less deadly and less infectious, in the simulation and the theory", () => {
        // Everyone vaccinated but the vaccine never protects (efficacy 0), and everyone infected would die (ifr 1).
        const deaths = (deathProtection: number, spreadProtection: number, beta = 0.4) => {
            const engine = new SimulationEngine();
            engine.configure({ seed: 4, layout: NETWORK_LAYOUTS[0], population: 1000, contacts: 8, contactVariation: false });
            const features = { exposed: false, waning: false, superspreading: false, vaccination: true };
            const params = {
                ...DEFAULT_PARAMS,
                contacts: 8,
                ifr: 1,
                vaccineEfficacy: 0,
                vaccineHalfLife: PARAMETERS.vaccineHalfLife.max,
                vaccineDeathProtection: deathProtection,
                vaccineSpreadProtection: spreadProtection,
            };
            engine.start({ runKey: "k", features, seed: 4, run: 0, indexCases: null, count: 3, vaccinated: 997, params, beta });
            const frame = engine.step({ runKey: "k", params, beta, days: 400 })!;
            return { died: frame.counts[compileModel(VACCINATED).indexOf.d], infected: frame.everInfected };
        };
        const unprotected = deaths(0, 0);
        const protectedFromDeath = deaths(0.9, 0);
        expect(protectedFromDeath.died / protectedFromDeath.infected).toBeLessThan(0.2);
        expect(unprotected.died / unprotected.infected).toBe(1);
        // Less infectious breakthroughs: a smaller outbreak (at a moderate transmission rate, short of saturation).
        expect(deaths(0, 0.9, 0.05).infected).toBeLessThan(deaths(0, 0, 0.05).infected / 2);

        const theory = (deathProtection: number) => {
            const params = modelParams(
                { ...DEFAULT_PARAMS, ifr: 0.5, vaccineEfficacy: 0, vaccineHalfLife: 11000, vaccineDeathProtection: deathProtection },
                0.3,
            );
            const curve = deterministicCurve(VACCINATED, params, 3, 1000, 1, 300, 999);
            return curve.series[compileModel(VACCINATED).indexOf.d][300];
        };
        expect(theory(0.8)).toBeCloseTo(theory(0) * 0.2, 0);
    });

    it("takes efficacy, waning and coverage from the disease and population", () => {
        expect(diseaseParams(Pathogen.get("covid-ancestral"), Group.Elderly)).toMatchObject({
            vaccineEfficacy: 0.88,
            vaccineHalfLife: 182,
            vaccineCoverage: 0.69,
        });
        // Lifelong: the longest half-life. Coverage only published for children: used for everyone.
        expect(diseaseParams(Pathogen.get("measles"), Group.All)).toMatchObject({
            vaccineEfficacy: 0.97,
            vaccineHalfLife: PARAMETERS.vaccineHalfLife.max,
            vaccineCoverage: 0.77,
        });
        expect(diseaseParams(Pathogen.get("rsv"), Group.All).vaccineCoverage).toBe(0.397);
    });
});
