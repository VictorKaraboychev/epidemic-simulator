import { Group, Pathogen, PathogenId, compileModel, fatalityAtAge, fatalityRate, seirdModel } from "epidemic-engine/advanced";
import { describe, expect, it } from "vitest";
import { averageFatality, fatalityScale, usesAges } from "./ages";
import { VISIBLE_PATHOGENS, buildSimulationPopulation } from "./catalog";
import { SimulationEngine } from "./engine";
import { DEFAULT_PARAMS, NETWORK_LAYOUTS, agePathogenOf, diseaseParams, fatalityOf } from "./simulation-config";

const FEATURES = { exposed: false, waning: false, superspreading: false, vaccination: false };
const CONFIG = { seed: 5, layout: NETWORK_LAYOUTS[0], population: 20_000, contacts: 8, contactVariation: false };

describe("realistic ages", () => {
    it("apply to everyone, where a pathogen has fatality by age and its overall data covers everyone", () => {
        const withAges = VISIBLE_PATHOGENS.filter((pathogen) => usesAges(pathogen, Group.All)).map((pathogen) => pathogen.id);
        expect(withAges).toEqual([
            PathogenId.CovidAncestral,
            PathogenId.CovidOmicron,
            PathogenId.InfluenzaA,
            PathogenId.Pertussis,
            PathogenId.Sars,
            PathogenId.Mers,
        ]);
        // A chosen group is everyone at that group's rate, and Custom has the slider's.
        expect(usesAges(Pathogen.CovidAncestral, Group.Elderly)).toBe(false);
        expect(agePathogenOf({ presetId: null, populationId: Group.All })).toBeNull();
        // Measles has no group for the elderly, so choosing them falls back to its overall rate.
        expect(agePathogenOf({ presetId: PathogenId.Measles, populationId: Group.Elderly })).toBeNull();
        // Pertussis has no group for adults, so it falls back to everyone: at their own ages.
        expect(agePathogenOf({ presetId: PathogenId.Pertussis, populationId: Group.Adults })).toBe(PathogenId.Pertussis);
    });

    it("set the fatality slider to the average over the population's ages", () => {
        const covid = Pathogen.CovidAncestral;
        const { ages } = buildSimulationPopulation({ ...CONFIG, population: 200_000 });
        const drawn = ages!.reduce((sum, age) => sum + fatalityAtAge(covid, age), 0) / ages!.length;
        expect(averageFatality(covid) / drawn).toBeCloseTo(1, 1);
        expect(diseaseParams(covid, Group.All).ifr).toBe(averageFatality(covid));
        expect(fatalityOf(covid, Group.Elderly)).toBe(fatalityRate(covid, Group.Elderly));
        expect(fatalityOf(Pathogen.Measles, Group.All)).toBe(fatalityRate(Pathogen.Measles, Group.All));
    });

    it("give each person their own age's rate", () => {
        const covid = Pathogen.CovidAncestral;
        const scale = fatalityScale(covid, Uint8Array.from([1, 25, 75]));
        [1, 25, 75].forEach((age, i) => expect(scale[i] * averageFatality(covid)).toBeCloseTo(fatalityAtAge(covid, age), 6));
    });

    it("decide who dies: at each age, about as many as its rate says", () => {
        const mers = Pathogen.Mers;
        const run = (agePathogen: PathogenId | null) => {
            const engine = new SimulationEngine();
            engine.configure(CONFIG);
            const params = { ...DEFAULT_PARAMS, contacts: CONFIG.contacts, ifr: averageFatality(mers) };
            engine.start({ runKey: "k", features: FEATURES, seed: 5, run: 0, indexCases: null, count: 5, vaccinated: 0, params, beta: 0.6, agePathogen });
            return engine.step({ runKey: "k", params, beta: 0.6, days: 500, agePathogen })!;
        };
        const { ages } = buildSimulationPopulation(CONFIG);
        const died = compileModel(seirdModel(FEATURES)).indexOf.d;
        const shareDead = (states: Uint8Array, from: number, to: number) => {
            const cases = [...states.keys()].filter((person) => states[person] !== 0 && ages![person] >= from && ages![person] <= to);
            return cases.filter((person) => states[person] === died).length / cases.length;
        };
        const byAge = run(PathogenId.Mers).states;
        expect(shareDead(byAge, 0, 14)).toBeCloseTo(fatalityAtAge(mers, 5), 1);
        expect(shareDead(byAge, 65, 100)).toBeCloseTo(fatalityAtAge(mers, 80), 1);
        // One rate for everyone: the same at any age.
        const flat = run(null).states;
        expect(shareDead(flat, 0, 14)).toBeCloseTo(averageFatality(mers), 1);
        expect(shareDead(flat, 65, 100)).toBeCloseTo(averageFatality(mers), 1);
    });
});
