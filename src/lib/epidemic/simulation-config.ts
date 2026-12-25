import {
    type Group,
    type ModelFeatures,
    Pathogen,
    PathogenId,
    type PathogenParams,
    type PathogenProfile,
    type SeirdModelParams,
    availableFeatures,
    vaccineParams as engineVaccineParams,
    fatalityRate,
    pathogenParams,
    seirdModel,
    vaccinatedCount,
} from "epidemic-engine/advanced";
import { averageFatality, usesAges } from "./ages";
import { DEFAULT_POPULATION_ID, effectivePopulation, randomSeed } from "./catalog";

/**
 * The interactive simulator's configuration, on top of the engine (`epidemic-engine`): its parameters as
 * sliders (each defined once, read by the sliders, the URL and validation), network layouts, playback timing, and
 * the setup a visitor shapes. The engine takes lifelong protection and flat infectiousness as infinite half-lives;
 * here they are the sliders' ends (`halfLifeOf`, `toSliders`).
 */

/* ─── Models ─── */

/** Protection sliders whose end means lifelong (or, for infectiousness, flat). */
export type LifelongParam = "immunityDelay" | "immunityHalfLife" | "vaccineHalfLife" | "infectiousnessHalfLife";
const LIFELONG_PARAMS: LifelongParam[] = ["immunityDelay", "immunityHalfLife", "vaccineHalfLife", "infectiousnessHalfLife"];

/**
 * A protection slider at its end means lifelong: protection that never wanes (an infinite half-life), or full
 * protection that never ends (an infinite delay). The engine takes the infinite value.
 */
export const halfLifeOf = (value: number, parameter: LifelongParam) => (value >= PARAMETERS[parameter].max ? Infinity : value);

/**
 * A pathogen's parameters (the engine's) as slider values: the infectious periods under the sliders' names, immunity
 * and the vaccine flattened, and an infinite half-life or delay as the slider's end. Immunity values a pathogen
 * doesn't publish are reset (no delay, no protection), not left at whatever the previous preset had.
 */
const toSliders = ({ immunity, vaccine, infectiousDays, fatalInfectiousDays, ...rest }: Partial<PathogenParams>): Partial<SimulationParams> => {
    const sliders: Partial<SimulationParams> = {
        ...rest,
        ...(infectiousDays !== undefined ? { recoveryDays: infectiousDays } : {}),
        ...(fatalInfectiousDays !== undefined ? { deathDays: fatalInfectiousDays } : {}),
        immunityDelay: immunity?.delay ?? 0,
        immunityDeathProtection: immunity?.deathProtection ?? 0,
        immunitySpreadProtection: immunity?.spreadProtection ?? 0,
        // A half-life where one is published, or lifelong (an infinite delay too); unmeasured leaves the slider be.
        ...(immunity?.halfLife !== undefined && (immunity.halfLife !== Infinity || immunity.delay === Infinity) ? { immunityHalfLife: immunity.halfLife } : {}),
        ...(vaccine
            ? {
                  vaccineEfficacy: vaccine.efficacy,
                  vaccineHalfLife: vaccine.halfLife ?? Infinity,
                  vaccineDeathProtection: vaccine.deathProtection ?? 0,
                  vaccineSpreadProtection: vaccine.spreadProtection ?? 0,
              }
            : {}),
    };
    for (const key of LIFELONG_PARAMS) if (sliders[key] === Infinity) sliders[key] = PARAMETERS[key].max;
    return sliders;
};

/* ─── Parameters ─── */

export type ParameterFormat = "percent" | "days" | "count" | "decimal";

export interface ParameterDefinition {
    min: number;
    max: number;
    step: number;
    default: number;
    format: ParameterFormat;
    /** Query-string key. */
    urlKey: string;
    integer?: boolean;
    /** Set by disease presets; changing it by hand switches to Custom (and it is only written to the URL for Custom). */
    presetControlled: boolean;
}

/** 1–30 days in tenths, so published means like Ebola's 7.5 and 16.4 days fit exactly. */
const INFECTIOUS_DAYS = { min: 1, max: 30, step: 0.1, format: "days", presetControlled: true } as const;

export const PARAMETERS = {
    /** Daily transmission probability per contact. */
    beta: { min: 0.01, max: 0.95, step: 0.001, default: 0.3, format: "percent", urlKey: "beta", presetControlled: true },
    recoveryDays: { ...INFECTIOUS_DAYS, default: 4, urlKey: "recoveryDays" },
    deathDays: { ...INFECTIOUS_DAYS, default: 4, urlKey: "deathDays" },
    /**
     * Up to 90%: Ebola's case fatality has reached 90% in past outbreaks. Steps fine enough that preset and age
     * values are never rounded off (0.0054% stays 0.0054%); keyboard users jump with Page Up / Page Down.
     */
    ifr: { min: 0, max: 0.9, step: 0.000001, default: 0.01, format: "percent", urlKey: "ifr", presetControlled: true },
    contacts: { min: 2, max: 24, step: 1, default: 3, format: "count", urlKey: "contacts", integer: true, presetControlled: true },
    initialCases: { min: 0, max: 5, step: 1, default: 1, format: "count", urlKey: "cases", integer: true, presetControlled: false },
    /**
     * Dispersion k of individual infectiousness (superspreading only): small k means most cases infect few people and
     * a few infect many (≈0.1 for COVID-19, ≈0.16 for SARS); large k means everyone is about equally infectious.
     */
    dispersion: { min: 0.05, max: 5, step: 0.01, default: 0.3, format: "decimal", urlKey: "k", presetControlled: true },
    /**
     * Days infected but not yet infectious (SEIRD only). From half a day, so influenza B's 0.6 fits; the simulation
     * moves in whole days, so anything under one day behaves as one.
     */
    latentDays: { min: 0.5, max: 21, step: 0.1, default: 3, format: "days", urlKey: "latentDays", presetControlled: true },
    /**
     * Days for infectiousness to halve over the infectious period: transmission is concentrated early (around symptom
     * onset) for most diseases. Presets fit it so simulated generation intervals match the published ones, keeping
     * the published infectious periods; the end of the slider means flat.
     */
    infectiousnessHalfLife: { min: 0.5, max: 30, step: 0.1, default: 30, format: "days", urlKey: "fades", presetControlled: true },
    /**
     * How variable latent periods are (coefficient of variation; SEIRD only), from each disease's incubation period: 0.2
     * for measles, whose rash comes almost like clockwork, to 0.8 for Ebola. No slider: presets set it, Custom uses 0.5.
     */
    latentVariation: { min: 0.1, max: 1, step: 0.01, default: 0.5, format: "decimal", urlKey: "latentCv", presetControlled: true },
    /** Days for protection against reinfection to halve after recovery (waning immunity only). The end means lifelong. */
    immunityHalfLife: { min: 30, max: 11000, step: 1, default: 180, format: "days", urlKey: "immunityHalfLife", presetControlled: true },
    /** Days of full protection after recovery before it starts to halve (waning immunity only). The end means lifelong. */
    immunityDelay: { min: 0, max: 730, step: 1, default: 0, format: "days", urlKey: "immunityDelay", presetControlled: true },
    /** Share of people vaccinated before the outbreak (vaccination only); changing it starts a new run. */
    vaccineCoverage: { min: 0, max: 1, step: 0.001, default: 0.5, format: "percent", urlKey: "coverage", presetControlled: true },
    /** Vaccine protection against infection at first (vaccination only). */
    vaccineEfficacy: { min: 0, max: 1, step: 0.001, default: 0.8, format: "percent", urlKey: "efficacy", presetControlled: true },
    /** Vaccinated people infected anyway (vaccination only): how much less likely to die, and less infectious. */
    vaccineDeathProtection: { min: 0, max: 1, step: 0.01, default: 0, format: "percent", urlKey: "vaccineDeath", presetControlled: true },
    vaccineSpreadProtection: { min: 0, max: 1, step: 0.01, default: 0, format: "percent", urlKey: "vaccineSpread", presetControlled: true },
    /** Reinfected people (waning immunity only): how much less likely to die, and less infectious. */
    immunityDeathProtection: { min: 0, max: 1, step: 0.01, default: 0, format: "percent", urlKey: "reinfectionDeath", presetControlled: true },
    immunitySpreadProtection: { min: 0, max: 1, step: 0.01, default: 0, format: "percent", urlKey: "reinfectionSpread", presetControlled: true },
    /** Days for vaccine protection to halve (vaccination only). The end means lifelong (or not measured to wane). */
    vaccineHalfLife: { min: 30, max: 11000, step: 1, default: 365, format: "days", urlKey: "vaccineHalfLife", presetControlled: true },
} as const satisfies Record<string, ParameterDefinition>;

export type SimulationParam = keyof typeof PARAMETERS;
export type SimulationParams = Record<SimulationParam, number>;

export const PARAMETER_KEYS = Object.keys(PARAMETERS) as SimulationParam[];
export const DEFAULT_PARAMS = Object.fromEntries(PARAMETER_KEYS.map((key) => [key, PARAMETERS[key].default])) as SimulationParams;
export const PRESET_PARAMS = PARAMETER_KEYS.filter((key) => PARAMETERS[key].presetControlled);

/**
 * The model's parameters from the simulator's (which also include contacts, initial cases and coverage), with slider
 * ends as infinite half-lives, and superspreading's dispersion only when it is on.
 */
export const modelParams = (params: SimulationParams, beta: number, superspreading = false): SeirdModelParams => ({
    beta,
    // Superspreading's individual dispersion; 0 means none (the network's uneven contacts already give the target k).
    dispersion: superspreading && params.dispersion > 0 ? params.dispersion : null,
    infectiousDays: params.recoveryDays,
    fatalInfectiousDays: params.deathDays,
    ifr: params.ifr,
    latentDays: params.latentDays,
    latentVariation: params.latentVariation,
    infectiousnessHalfLife: halfLifeOf(params.infectiousnessHalfLife, "infectiousnessHalfLife"),
    immunity: {
        halfLife: halfLifeOf(params.immunityHalfLife, "immunityHalfLife"),
        delay: halfLifeOf(params.immunityDelay, "immunityDelay"),
        deathProtection: params.immunityDeathProtection,
        spreadProtection: params.immunitySpreadProtection,
    },
    vaccine: {
        efficacy: params.vaccineEfficacy,
        halfLife: halfLifeOf(params.vaccineHalfLife, "vaccineHalfLife"),
        deathProtection: params.vaccineDeathProtection,
        spreadProtection: params.vaccineSpreadProtection,
    },
});

/** The simulator opens on this disease. */
export const DEFAULT_PRESET_ID: PathogenId = PathogenId.CovidAncestral;

/* ─── Timing ─── */

/** Runs play at this many simulated days a second unless the speed control says otherwise. */
export const DEFAULT_DAYS_PER_SECOND = 4;
/**
 * A run that falls behind (a very large network can't draw 60 frames a second) steps more days at once to keep the
 * pace, up to this many milliseconds' worth: a hiccup never jumps further than this.
 */
const MAX_CATCH_UP_MS = 300;

/**
 * How a speed (simulated days a second) plays: the run steps on animation frames, one day at a time as often as the
 * pace allows (≈ 60 fps from 60 days a second), then several days per frame. So faster speeds look smoother instead of
 * jumping further each tick.
 */
export const tickTiming = (daysPerSecond: number) => {
    const dayMs = 1000 / Math.max(1, daysPerSecond);
    return { dayMs, maxDays: Math.max(1, Math.round(MAX_CATCH_UP_MS / dayMs)) };
};

/**
 * The days to step now, given the days `owed` by the clock (fractional), and what's carried to the next frame: whole
 * days only, so the pace is exact; when frames can't keep up a step covers several; a long stall is dropped past the
 * catch-up limit.
 */
export const takeDays = (owed: number, timing: ReturnType<typeof tickTiming>) => {
    const days = Math.min(timing.maxDays, Math.floor(owed));
    return { days, owed: Math.min(owed - days, timing.maxDays) };
};
/** A step should take at most about this long (milliseconds), so a large network keeps moving instead of jumping. */
const MAX_STEP_MS = 100;

/**
 * The most days to step at once, from how long the last step took: when days are slow to simulate and draw (a million
 * people near the peak), many short steps look smooth where one long one would freeze.
 */
export const maxStepDays = (timing: ReturnType<typeof tickTiming>, last: { days: number; ms: number } | null) =>
    last ? Math.min(timing.maxDays, Math.max(1, Math.floor((MAX_STEP_MS * last.days) / Math.max(1, last.ms)))) : timing.maxDays;

/** The measured pace (simulated days a second) covers about this long, and shows once it covers at least `MIN_RATE_SPAN_MS`. */
const RATE_WINDOW_MS = 1000;
const MIN_RATE_SPAN_MS = 250;

export interface RateSample {
    /** When the frame arrived (milliseconds) and the day it showed. */
    time: number;
    day: number;
}

/**
 * The pace a run is actually playing at, in simulated days a second: `sample` joins `samples` (kept to the last
 * `RATE_WINDOW_MS`, plus the one just before, so the span is full), and the rate is the days covered over the time
 * taken. Null until there's enough to measure. A large network can fall behind the chosen speed; this shows by how much.
 */
export const measureRate = (samples: RateSample[], sample: RateSample) => {
    samples.push(sample);
    while (samples.length > 2 && sample.time - samples[1].time >= RATE_WINDOW_MS) samples.shift();
    const first = samples[0];
    const span = sample.time - first.time;
    return span >= MIN_RATE_SPAN_MS ? ((sample.day - first.day) * 1000) / span : null;
};

/** A run playing at under this share of its chosen speed is falling behind (the view says so). */
export const BEHIND_SHARE = 0.9;

/** Pause between runs when auto run starts the next one. */
export const LOOP_PAUSE_MS = 2600;

/* ─── Network ─── */

/** The population it opens with. */
export const POPULATION = 250;
/** Population sizes offered (each a fresh network; a million take about two seconds to build). */
export const POPULATION_SIZES = [250, 1000, 5000, 20000, 100000, 1000000];

export interface NetworkLayout {
    id: string;
    /** World size: the network is built in these units and the view scales it to the screen. */
    width: number;
    height: number;
}

/**
 * World sizes, one per canvas shape, large enough that tens of thousands of people stay legible (dots and spacing
 * shrink with the crowd; see `buildSimulationPopulation`). The view picks the one closest to its canvas's aspect ratio and
 * stretches it to fit, so resizing within a shape never rebuilds the network, and a shared link draws the same network
 * on any screen of that shape.
 */
export const NETWORK_LAYOUTS: NetworkLayout[] = [
    { id: "wide", width: 1600, height: 900 },
    { id: "square", width: 1200, height: 1000 },
    { id: "tall", width: 800, height: 1000 },
];

/** The layout whose aspect ratio is closest (on a log scale) to `width / height`. */
export const layoutForAspect = (width: number, height: number) => {
    const aspect = Math.log(width / Math.max(1, height));
    return NETWORK_LAYOUTS.reduce((best, layout) =>
        Math.abs(Math.log(layout.width / layout.height) - aspect) < Math.abs(Math.log(best.width / best.height) - aspect) ? layout : best,
    );
};

/* ─── Chart span ─── */

/** The x-axis runs until the theory predicts no one infected, but never shorter than this. */
export const MIN_CHART_DAYS = 10;
/** The theory curve is computed this far ahead at most: near R₀ = 1 an outbreak can smoulder for years. */
export const MAX_THEORY_DAYS = 1095;

/* ─── Setup ─── */

/** Everything a visitor can set, e.g. for a shareable URL. */
export interface SimulationSetup {
    presetId: PathogenId | null;
    populationId: Group;
    params: SimulationParams;
    superspreaders: boolean;
    /** Decides the people, their contacts and who starts infected. */
    seed: number;
    autoRun: boolean;
    /** Replays of this setup (Reset, Play again): each run's luck comes from the seed and this number. */
    run: number;
    /** People picked by hand as the initial infected; null to take the first `initialCases` in the seeded order. */
    indexCases: number[] | null;
    /**
     * Model features switched on (each only takes effect if the disease has a value for it, or for Custom). The latent
     * period (an exposed compartment) is always part of the model.
     */
    waning: boolean;
    vaccination: boolean;
    /** People in the network. */
    people: number;
}

/** The share of infections that are fatal for a population: a group's rate, or everyone's average over their ages. */
export const fatalityOf = (disease: PathogenProfile, populationId: Group) =>
    usesAges(disease, populationId) ? averageFatality(disease) : fatalityRate(disease, populationId);

/** The slider values a disease sets for a population (see the engine's `pathogenParams`). */
export const diseaseParams = (disease: PathogenProfile, populationId: Group) => ({
    ...toSliders(pathogenParams(disease, populationId)),
    ifr: fatalityOf(disease, populationId),
});

/** The pathogen whose rates by age decide who dies in this setup, or null when everyone has the same rate. */
export const agePathogenOf = ({ presetId, populationId }: Pick<SimulationSetup, "presetId" | "populationId">): PathogenId | null => {
    const pathogen = presetId ? Pathogen.get(presetId) : null;
    return usesAges(pathogen, effectivePopulation(pathogen, populationId)) ? presetId : null;
};

/** The slider values a disease's vaccine sets for a population (see the engine's `vaccineParams`). */
export const vaccineParams = (disease: PathogenProfile, populationId: Group) => toSliders(engineVaccineParams(disease, populationId));

/** The features in effect: switched on, and available for the chosen disease. */
type FeatureSetup = Pick<SimulationSetup, "presetId" | "waning" | "superspreaders"> & Partial<Pick<SimulationSetup, "vaccination">>;

export const effectiveFeatures = (setup: FeatureSetup): ModelFeatures => {
    const available = availableFeatures(setup.presetId ? Pathogen.get(setup.presetId) : null);
    return {
        // Always: every disease has a published latent period (and Custom has its slider).
        exposed: available.exposed,
        waning: setup.waning && available.waning,
        superspreading: setup.superspreaders && available.superspreading,
        vaccination: Boolean(setup.vaccination) && available.vaccination,
    };
};

/** How many people a setup vaccinates before the outbreak (none unless vaccination is in effect). */
export const vaccinatedOf = (setup: FeatureSetup & Pick<SimulationSetup, "params" | "people">) =>
    effectiveFeatures(setup).vaccination ? vaccinatedCount(setup.params.vaccineCoverage, setup.people) : 0;

/** The model a setup runs. */
export const modelOf = (setup: FeatureSetup) => seirdModel(effectiveFeatures(setup));

/** Fills in a partial setup: a preset's own parameters win over loose ones, as in the UI. */
export const resolveSetup = (setup: Partial<SimulationSetup> = {}, startPaused: boolean): SimulationSetup => {
    const presetId = setup.presetId !== undefined ? setup.presetId : DEFAULT_PRESET_ID;
    const populationId = setup.populationId ?? DEFAULT_POPULATION_ID;
    const preset = presetId ? Pathogen.get(presetId) : null;
    const indexCases = setup.indexCases?.length ? setup.indexCases.slice(0, PARAMETERS.initialCases.max) : null;
    const initialCases = indexCases?.length ?? setup.params?.initialCases ?? DEFAULT_PARAMS.initialCases;
    const params: SimulationParams = preset
        ? { ...DEFAULT_PARAMS, ...diseaseParams(preset, populationId), initialCases }
        : { ...DEFAULT_PARAMS, ...setup.params, initialCases };
    return {
        presetId,
        populationId,
        params,
        superspreaders: setup.superspreaders ?? false,
        seed: setup.seed ?? randomSeed(),
        autoRun: setup.autoRun ?? !startPaused,
        run: setup.run ?? 0,
        indexCases,
        waning: setup.waning ?? false,
        vaccination: setup.vaccination ?? false,
        people: setup.people ?? POPULATION,
    };
};
