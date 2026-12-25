import { PathogenId } from "epidemic-engine/advanced";
import { describe, expect, it } from "vitest";
import { SimulationEngine } from "./engine";
import { ENSEMBLE_YEARS, type EnsembleRequest, type EnsembleRun, runOutbreak, summarizeRuns } from "./ensemble";
import { networkConfigOf, runInputs } from "./machine";
import { NETWORK_LAYOUTS, agePathogenOf, effectiveFeatures, modelOf, resolveSetup } from "./simulation-config";

const requestFor = (indexCases: number[] | null = null): { request: EnsembleRequest; engine: SimulationEngine } => {
    const setup = resolveSetup({ presetId: PathogenId.CovidAncestral, people: 1000, seed: 24680, indexCases }, true);
    const config = networkConfigOf(setup, NETWORK_LAYOUTS[0]);
    const { beta, dispersion } = runInputs(setup, new SimulationEngine().configure(config));
    const engine = new SimulationEngine();
    engine.prepare(config);
    return {
        engine,
        request: {
            config,
            start: {
                features: effectiveFeatures(setup),
                seed: setup.seed,
                indexCases,
                count: setup.params.initialCases,
                vaccinated: 0,
                params: { ...setup.params, dispersion },
                beta,
                agePathogen: agePathogenOf(setup),
            },
            deathsIn: modelOf(setup).compartments.findIndex((compartment) => compartment.dead),
        },
    };
};

const run = (infected: number[], everInfected: number, deaths = 0): EnsembleRun => ({
    infected: Uint32Array.from(infected),
    everInfected,
    deaths,
    ongoing: infected[infected.length - 1] > 0,
});

describe("running many outbreaks", () => {
    it("runs each to its end, the same every time, whatever ran before it", () => {
        const { engine, request } = requestFor();
        const results = Array.from({ length: 6 }, (_, k) => runOutbreak(engine, request, k));
        for (const result of results) {
            expect(result.infected[0]).toBe(1);
            expect(result.infected[result.infected.length - 1]).toBe(0);
            expect(result.ongoing).toBe(false);
            expect(result.everInfected).toBeGreaterThanOrEqual(Math.max(...result.infected));
        }
        expect(new Set(results.map((result) => result.infected.join())).size).toBeGreaterThan(1);
        const { engine: fresh } = requestFor();
        expect(runOutbreak(fresh, request, 4)).toEqual(results[4]);
    });

    it("starts each with different people, unless they were picked by hand", () => {
        const casesOf = (indexCases: number[] | null) => {
            const { engine, request } = requestFor(indexCases);
            const starts: string[] = [];
            const start = engine.start.bind(engine);
            engine.start = (options) => {
                const frame = start(options);
                starts.push(frame.indexCases.join());
                return frame;
            };
            for (let k = 0; k < 5; k++) runOutbreak(engine, request, k);
            return new Set(starts);
        };
        expect(casesOf(null).size).toBe(5);
        expect([...casesOf([12, 40])]).toEqual(["12,40"]);
    });
});

describe("outbreaks that never die out", () => {
    it("are stopped after the most years they may run", () => {
        const { engine, request } = requestFor();
        // Protection that's gone within days, so people keep being infected again.
        const { params, features } = request.start;
        const start = {
            ...request.start,
            features: { ...features, waning: true },
            params: { ...params, immunityDelay: 0, immunityHalfLife: 30, ifr: 0 },
            agePathogen: null,
        };
        const result = runOutbreak(engine, { ...request, start: { ...start, count: 5 } }, 0);
        expect(result.ongoing).toBe(true);
        expect(result.infected.length).toBe(365 * ENSEMBLE_YEARS + 1);
    });
});

describe("summing them up", () => {
    it("separates those that fizzled, and takes the median and ranges over the rest", () => {
        const fizzled = [run([1, 0], 1), run([1, 1, 0], 2)];
        const major = Array.from({ length: 6 }, (_, k) => run([1, 10 * (k + 1), 5, 0], 100 * (k + 1), k));
        const summary = summarizeRuns([...fizzled, ...major], 1000);
        expect(summary.runs).toBe(8);
        expect(summary.fizzled).toBeCloseTo(0.25);
        expect(summary.major!.everInfected.median).toBeCloseTo(0.35);
        expect(summary.major!.peakDay).toMatchObject({ median: 1, low: 1, high: 1 });
        expect(summary.major!.deaths.median).toBeCloseTo(2.5);
        const { bands } = summary.major!;
        // Day 1: 10, 20 … 60.
        expect([bands.low50[1], bands.median[1], bands.high50[1]]).toEqual([22.5, 35, 47.5]);
        expect(bands.low95[1]).toBeCloseTo(11.25);
        expect(bands.high95[1]).toBeCloseTo(58.75);
    });

    it("counts an outbreak that's over as no one infected", () => {
        const { bands } = summarizeRuns([run([5, 0], 50), run([5, 5, 5, 0], 50), run([5, 5, 5, 0], 50)], 100).major!;
        expect([...bands.median]).toEqual([5, 5, 5, 0]);
        expect(bands.low95[2]).toBeLessThan(1);
    });

    it("has no ranges when none took off", () => {
        expect(summarizeRuns([run([1, 0], 1)], 1000)).toEqual({ runs: 1, fizzled: 1, ongoing: 0, major: null });
    });

    it("counts those still going when they were stopped", () => {
        expect(summarizeRuns([run([5, 4], 50), run([5, 0], 50), run([5, 0], 50), run([1, 0], 1)], 1000).ongoing).toBeCloseTo(0.25);
    });
});
