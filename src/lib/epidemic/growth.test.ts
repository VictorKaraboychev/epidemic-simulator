import {
    PathogenId,
    calibrateTheory,
    deterministicCurve,
    estimateR0,
    logGrowth,
    shiftTheory,
    theoryInfections,
    withStagesScaled,
} from "epidemic-engine/advanced";
import { describe, expect, it } from "vitest";
import { SimulationEngine } from "./engine";
import { networkConfigOf, runInputs } from "./machine";
import { MAX_THEORY_DAYS, NETWORK_LAYOUTS, effectiveFeatures, modelOf, modelParams, resolveSetup } from "./simulation-config";

const peakOf = (series: Float64Array) => series.reduce((best, value, day) => (value > series[best] ? day : best), 0);

describe("early growth", () => {
    it("times measles' reference curve to the network, where outbreaks run ahead of a well-mixed population", () => {
        const setup = resolveSetup({ presetId: PathogenId.Measles, people: 20_000, seed: 31 }, true);
        const engine = new SimulationEngine();
        const info = engine.configure(networkConfigOf(setup, NETWORK_LAYOUTS[0]));
        const { beta, dispersion } = runInputs(setup, info);
        const runParams = { ...setup.params, beta, dispersion };
        const growth = engine.measureGrowth({ features: effectiveFeatures(setup), params: runParams, beta, seed: setup.seed, initialCases: 1, vaccinated: 0 })!;
        expect(growth.rate).toBeGreaterThan(0);
        const model = modelOf(setup);
        const params = modelParams(runParams, beta, false);
        const r0 = estimateR0(model, params, info.reproduction);
        const curve = (scale: number) => deterministicCurve(model, withStagesScaled(params, scale), r0, 20_000, 1, MAX_THEORY_DAYS);
        const { scale, shift } = calibrateTheory(curve, [0], 1, growth);
        // Faster on the network: stages shortened, and the calibrated curve grows as fast as measured.
        expect(scale).toBeLessThan(1);
        expect(logGrowth(theoryInfections(curve(scale), [0], 1), growth.low, growth.high)).toBeCloseTo(growth.rate, 1);
        // Same R₀, so the same final size; earlier peak.
        const [plain, timed] = [curve(1), shiftTheory(curve(scale), shift)];
        expect(timed.series[0][MAX_THEORY_DAYS]).toBeCloseTo(plain.series[0][MAX_THEORY_DAYS], 0);
        expect(peakOf(timed.infected)).toBeLessThan(peakOf(plain.infected));
    });
});
