import { Group, PathogenId } from "epidemic-engine/advanced";
import { describe, expect, it } from "vitest";
import { SIMULATION_URL_SCHEMA, toSetup, toUrlValues } from "@/hooks/use-simulation-url";
import { parseUrlValues, withUrlValues } from "@/hooks/use-url-state";
import type { SimulationSetup } from "@/lib/epidemic/simulation-config";

const custom: SimulationSetup = {
    presetId: null,
    populationId: Group.Adults,
    params: {
        beta: 0.271,
        recoveryDays: 16.4,
        deathDays: 7.5,
        ifr: 0.0054,
        contacts: 6,
        initialCases: 3,
        latentDays: 3,
        latentVariation: 0.4,
        infectiousnessHalfLife: 3,
        immunityHalfLife: 200,
        immunityDelay: 30,
        vaccineCoverage: 0.4,
        vaccineEfficacy: 0.7,
        vaccineHalfLife: 200,
        vaccineDeathProtection: 0.5,
        vaccineSpreadProtection: 0.2,
        immunityDeathProtection: 0.6,
        immunitySpreadProtection: 0.1,
        dispersion: 0.3,
    },
    superspreaders: true,
    seed: 54321,
    autoRun: false,
    run: 2,
    indexCases: [4, 17, 120],
    waning: true,
    vaccination: true,
    people: 5000,
};

const roundTrip = (setup: SimulationSetup) => {
    const url = withUrlValues(SIMULATION_URL_SCHEMA, toUrlValues(setup) as never, "https://example.org/");
    return { url, setup: toSetup(parseUrlValues(SIMULATION_URL_SCHEMA, url.searchParams)) };
};

describe("simulation URL", () => {
    it("round-trips a custom setup", () => {
        const { setup } = roundTrip(custom);
        expect(setup).toEqual({ ...custom });
    });

    it("writes only the preset, population, people, cases and seed for a disease preset", () => {
        const { url } = roundTrip({
            ...custom,
            presetId: PathogenId.Measles,
            superspreaders: false,
            autoRun: true,
            run: 0,
            indexCases: null,
            waning: false,
            vaccination: false,
            people: 1000,
        });
        expect([...url.searchParams.keys()].sort()).toEqual(["cases", "disease", "people", "population", "seed"]);
        expect(url.searchParams.get("disease")).toBe("measles");
    });

    it("writes the replay number and hand-picked infected only when used", () => {
        const { url } = roundTrip(custom);
        expect(url.searchParams.get("run")).toBe("2");
        expect(url.searchParams.get("infected")).toBe("4,17,120");
        const values = parseUrlValues(SIMULATION_URL_SCHEMA, new URLSearchParams("infected=1,x&run=-1"));
        expect(values).toEqual({});
    });

    it("uses the 'population' key, not 'age'", () => {
        const { url } = roundTrip(custom);
        expect(url.searchParams.get("population")).toBe("adults");
        expect(url.searchParams.has("age")).toBe(false);
    });

    it("ignores a population size that isn't offered", () => {
        expect(toSetup(parseUrlValues(SIMULATION_URL_SCHEMA, new URLSearchParams("people=250")))).toEqual({});
    });

    it("ignores unknown diseases and out-of-range values", () => {
        const values = parseUrlValues(SIMULATION_URL_SCHEMA, new URLSearchParams("disease=influenza-b&beta=2&cases=9&seed=12&population=teens"));
        expect(values).toEqual({});
    });

    it("leaves out keys that are not in the URL", () => {
        expect(toSetup({ disease: "custom" })).toEqual({ presetId: null });
    });
});
