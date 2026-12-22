import { Group, Pathogen, PathogenId, availableFeatures, seirdModel } from "epidemic-engine/advanced";
import { describe, expect, it } from "vitest";
import { SimulationEngine } from "./engine";
import {
    DEFAULT_PARAMS,
    NETWORK_LAYOUTS,
    PARAMETERS,
    type SimulationParams,
    diseaseParams,
    effectiveFeatures,
    halfLifeOf,
    modelParams,
} from "./simulation-config";

/** The run's settings, as the sliders hold them. */
const PARAMS: SimulationParams = {
    ...DEFAULT_PARAMS,
    beta: 0.35,
    recoveryDays: 5,
    deathDays: 5,
    ifr: 0,
    latentDays: 2,
    latentVariation: 0.5,
    immunityHalfLife: 60,
};
const [, , R] = [0, 1, 2];

describe("waning immunity", () => {
    it("reports how far each recovered person's immunity has faded", () => {
        const engine = new SimulationEngine();
        engine.configure({ seed: 5, layout: NETWORK_LAYOUTS[0], population: 250, contacts: 4, contactVariation: false });
        engine.start({
            runKey: "k",
            features: { exposed: false, waning: true, superspreading: false, vaccination: false },
            seed: 5,
            run: 0,
            indexCases: null,
            count: 3,
            vaccinated: 0,
        });
        let frame = engine.step({
            runKey: "k",
            params: {
                ...PARAMS,
                contacts: 4,
                initialCases: 3,
                dispersion: 0.3,
                immunityDelay: 0,
                vaccineCoverage: 0,
                vaccineEfficacy: 0,
                vaccineHalfLife: 365,
                vaccineDeathProtection: 0,
                vaccineSpreadProtection: 0,
                immunityDeathProtection: 0,
                immunitySpreadProtection: 0,
                infectiousnessHalfLife: 30,
            },
            beta: 0.35,
            days: 60,
        })!;
        const recovered = [...frame.states.keys()].filter((person) => frame.states[person] === R);
        expect(recovered.length).toBeGreaterThan(0);
        expect(recovered.some((person) => frame.shade[person] > 0)).toBe(true);
        frame = engine.step({
            runKey: "k",
            params: {
                ...PARAMS,
                contacts: 4,
                initialCases: 3,
                dispersion: 0.3,
                immunityDelay: 0,
                vaccineCoverage: 0,
                vaccineEfficacy: 0,
                vaccineHalfLife: 365,
                vaccineDeathProtection: 0,
                vaccineSpreadProtection: 0,
                immunityDeathProtection: 0,
                immunitySpreadProtection: 0,
                infectiousnessHalfLife: 30,
            },
            beta: 0.35,
            days: 1,
        })!;
        frame.states.forEach((compartment, person) => compartment !== R && expect(frame.shade[person]).toBe(0));
    });
});

describe("model features by disease", () => {
    it("are available only with a cited value, except for Custom", () => {
        expect(availableFeatures(null)).toEqual({ exposed: true, waning: true, superspreading: true, vaccination: true });
        expect(availableFeatures(Pathogen.get("measles")).exposed).toBe(true);
        expect(effectiveFeatures({ presetId: null, waning: true, superspreaders: true, vaccination: true })).toEqual({
            exposed: true,
            waning: true,
            superspreading: true,
            vaccination: true,
        });
        // The latent period is always part of the model.
        expect(effectiveFeatures({ presetId: PathogenId.CovidAncestral, waning: false, superspreaders: false })).toEqual({
            exposed: true,
            waning: false,
            superspreading: false,
            vaccination: false,
        });
    });
});

describe("waning fitted to published protection", () => {
    it("makes lifelong immunity (measles) full protection that never ends", () => {
        const measles = Pathogen.get("measles");
        expect(availableFeatures(measles).waning).toBe(true);
        const params = diseaseParams(measles, Group.All);
        expect(params.immunityDelay).toBe(PARAMETERS.immunityDelay.max);
        expect(halfLifeOf(params.immunityDelay!, "immunityDelay")).toBe(Infinity);
        const model = seirdModel({ exposed: false, waning: true });
        // The sliders' ends, as the engine takes them (`modelParams` does this for a run).
        const recovered = model.compartments[R].susceptibilityAfter!(
            modelParams({ ...PARAMS, immunityDelay: params.immunityDelay!, immunityHalfLife: params.immunityHalfLife! }, PARAMS.beta),
        );
        expect(recovered(100_000)).toBe(0);
    });
});
