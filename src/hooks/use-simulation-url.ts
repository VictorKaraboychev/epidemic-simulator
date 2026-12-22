import { useCallback } from "react";
import { Group, type PathogenId } from "epidemic-engine/advanced";
import { URL_CODECS, type UrlCodec, useUrlState, withUrlValues } from "@/hooks/use-url-state";
import { MAX_SEED, MIN_SEED, VISIBLE_PATHOGENS } from "@/lib/epidemic/catalog";
import { PARAMETERS, PARAMETER_KEYS, POPULATION, POPULATION_SIZES, type SimulationParams, type SimulationSetup } from "@/lib/epidemic/simulation-config";

const CUSTOM = "custom";

/** Upper bounds for values that have no natural one (people indices and replay numbers). */
const MAX_PERSON = 1_000_000;
const MAX_RUN = 1_000_000;

/** One codec per parameter, keyed by its URL key; ranges and integer-ness come from `PARAMETERS`. */
const PARAMETER_CODECS: Record<string, UrlCodec<number>> = Object.fromEntries(
    PARAMETER_KEYS.map((key) => {
        const parameter = PARAMETERS[key];
        return [parameter.urlKey, "integer" in parameter && parameter.integer ? URL_CODECS.integer(parameter) : URL_CODECS.number(parameter)];
    }),
);

/**
 * Query-string keys for the simulator, e.g. `?disease=covid-ancestral&population=elderly&seed=48213`.
 * Parameters a preset sets are written only for "custom". `run` (a replay with new luck) and `infected` (people
 * picked by hand) are written only when used, so a link reproduces the exact outbreak.
 */
export const SIMULATION_URL_SCHEMA = {
    disease: URL_CODECS.oneOf([...VISIBLE_PATHOGENS.map((preset) => preset.id as PathogenId), CUSTOM]),
    // "population" rather than "age", so other population types can share the key later.
    population: URL_CODECS.oneOf(Object.values(Group)),
    ...PARAMETER_CODECS,
    superspreading: URL_CODECS.boolean,
    seed: URL_CODECS.integer({ min: MIN_SEED, max: MAX_SEED }),
    run: URL_CODECS.integer({ min: 0, max: MAX_RUN }),
    infected: URL_CODECS.integerList({ min: 0, max: MAX_PERSON, maxLength: PARAMETERS.initialCases.max }),
    auto: URL_CODECS.boolean,
    /** Model features: waning immunity, vaccination (the latent period is always part of the model). */
    waning: URL_CODECS.boolean,
    vaccination: URL_CODECS.boolean,
    /** Population size (only the sizes the simulator offers). */
    people: URL_CODECS.oneOf(POPULATION_SIZES.map(String)),
};

/** Parsed query values (parameters are under their URL keys). */
export interface SimulationUrlValues {
    disease?: string;
    population?: SimulationSetup["populationId"];
    superspreading?: boolean;
    seed?: number;
    run?: number;
    infected?: number[];
    auto?: boolean;
    waning?: boolean;
    vaccination?: boolean;
    people?: string;
    [parameterKey: string]: unknown;
}

export const toSetup = (values: SimulationUrlValues): Partial<SimulationSetup> => {
    const setup: Partial<SimulationSetup> = {};
    if (values.disease) setup.presetId = values.disease === CUSTOM ? null : (values.disease as PathogenId);
    if (values.population) setup.populationId = values.population;
    if (values.superspreading !== undefined) setup.superspreaders = values.superspreading;
    if (values.seed !== undefined) setup.seed = values.seed;
    if (values.run !== undefined) setup.run = values.run;
    if (values.infected !== undefined) setup.indexCases = values.infected;
    if (values.auto !== undefined) setup.autoRun = values.auto;
    if (values.waning !== undefined) setup.waning = values.waning;
    if (values.vaccination !== undefined) setup.vaccination = values.vaccination;
    if (values.people) setup.people = Number(values.people);

    const params: Partial<SimulationParams> = {};
    for (const key of PARAMETER_KEYS) {
        const value = values[PARAMETERS[key].urlKey];
        if (typeof value === "number") params[key] = value;
    }
    if (Object.keys(params).length > 0) setup.params = params as SimulationParams;
    return setup;
};

export const toUrlValues = (setup: SimulationSetup): SimulationUrlValues => {
    const custom = setup.presetId === null;
    const values: SimulationUrlValues = {
        disease: setup.presetId ?? CUSTOM,
        population: setup.populationId,
        superspreading: setup.superspreaders || undefined,
        seed: setup.seed,
        run: setup.run > 0 ? setup.run : undefined,
        infected: setup.indexCases ?? undefined,
        auto: setup.autoRun ? undefined : false,
        waning: setup.waning || undefined,
        vaccination: setup.vaccination || undefined,
        people: setup.people === POPULATION ? undefined : String(setup.people),
    };
    for (const key of PARAMETER_KEYS) {
        const parameter = PARAMETERS[key];
        values[parameter.urlKey] = custom || !parameter.presetControlled ? setup.params[key] : undefined;
    }
    return values;
};

/**
 * The simulator's settings in the URL: `initialSetup` to start from (with `fromUrl` when a link carried any),
 * and `persist(setup)` to write the current settings back.
 */
export const useSimulationUrl = () => {
    const { initial, write } = useUrlState(SIMULATION_URL_SCHEMA);
    const initialSetup = toSetup(initial as SimulationUrlValues);
    // Kept stable on purpose: the simulator's persist effect depends on it.
    const persist = useCallback((setup: SimulationSetup) => write(toUrlValues(setup) as never), [write]);

    /** A link that reopens exactly this setup. */
    const shareUrl = (setup: SimulationSetup) => withUrlValues(SIMULATION_URL_SCHEMA, toUrlValues(setup) as never, window.location.href).toString();

    return { initialSetup, fromUrl: Object.keys(initial).length > 0, persist, shareUrl };
};
