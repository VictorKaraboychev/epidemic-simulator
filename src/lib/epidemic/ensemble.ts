/**
 * Many outbreaks with the same settings, to show how much chance alone changes the outcome. They share one network;
 * each has its own luck and, unless the initial infected were picked by hand, its own initial infected.
 */
import { MAJOR_OUTBREAK_SHARE, type Spread, luckSeed, spreadOf } from "epidemic-engine/advanced";
import type { NetworkConfig } from "./catalog";
import type { SimulationEngine, StartRequest } from "./engine";

/** Outbreaks per setup. */
export const ENSEMBLE_RUNS = 100;
/**
 * Outbreaks still going after this many years are stopped there: with waning immunity they can go on for good. The
 * view's wording follows.
 */
export const ENSEMBLE_YEARS = 3;
export const ENSEMBLE_DAYS = 365 * ENSEMBLE_YEARS;

/** Mixed into each run's seed for who starts infected. */
const CASES_SALT = 0x52dce729;
const RUN_KEY = "ensemble";

/** The settings the outbreaks share. */
export interface EnsembleRequest {
    config: NetworkConfig;
    start: Required<Pick<StartRequest, "features" | "seed" | "indexCases" | "count" | "vaccinated" | "params" | "beta" | "agePathogen">>;
    /** Which compartment counts deaths. */
    deathsIn: number;
}

/** One outbreak, start to finish. */
export interface EnsembleRun {
    /** People carrying the infection each day, from day 0. */
    infected: Uint32Array;
    everInfected: number;
    deaths: number;
    /** Still going when it was stopped, after `ENSEMBLE_YEARS`. */
    ongoing: boolean;
}

/** Runs the `run`th outbreak on an engine whose network is ready (`prepare`). */
export const runOutbreak = (engine: SimulationEngine, { start, deathsIn }: EnsembleRequest, run: number): EnsembleRun => {
    const { params, beta, agePathogen } = start;
    const first = engine.start({ ...start, runKey: RUN_KEY, run, casesSeed: luckSeed(start.seed, run) ^ CASES_SALT });
    const last = engine.step({ runKey: RUN_KEY, params, beta, agePathogen, days: ENSEMBLE_DAYS })!;
    return {
        infected: Uint32Array.from([first.infected, ...last.days.map((day) => day.infected)]),
        everInfected: last.everInfected,
        deaths: last.counts[deathsIn],
        ongoing: last.infected > 0,
    };
};

/** People infected on each day across the outbreaks: the median, and the middle 50% and 95%. */
export interface Bands {
    median: Float64Array;
    low50: Float64Array;
    high50: Float64Array;
    low95: Float64Array;
    high95: Float64Array;
}

export interface EnsembleSummary {
    /** How many outbreaks this covers, and the share that fizzled (infected under `MAJOR_OUTBREAK_SHARE` of people). */
    runs: number;
    fizzled: number;
    /** The share still going after `ENSEMBLE_YEARS`, when they were stopped. */
    ongoing: number;
    /** Over those that took off; null if none did. */
    major: { bands: Bands; everInfected: Spread; peak: Spread; peakDay: Spread; deaths: Spread } | null;
}

/** The value a share `q` of the way through sorted values, between the two nearest. */
const quantile = (sorted: Float64Array, q: number) => {
    const at = q * (sorted.length - 1);
    const below = Math.floor(at);
    return sorted[below] + (sorted[Math.min(sorted.length - 1, below + 1)] - sorted[below]) * (at - below);
};

const bandsOf = (runs: EnsembleRun[]): Bands => {
    const days = Math.max(...runs.map((run) => run.infected.length));
    const empty = () => new Float64Array(days);
    const bands: Bands = { median: empty(), low50: empty(), high50: empty(), low95: empty(), high95: empty() };
    const today = new Float64Array(runs.length);
    for (let day = 0; day < days; day++) {
        // An outbreak that's over has no one infected.
        for (let k = 0; k < runs.length; k++) today[k] = runs[k].infected[day] ?? 0;
        today.sort();
        bands.median[day] = quantile(today, 0.5);
        bands.low50[day] = quantile(today, 0.25);
        bands.high50[day] = quantile(today, 0.75);
        bands.low95[day] = quantile(today, 0.025);
        bands.high95[day] = quantile(today, 0.975);
    }
    return bands;
};

/** Sums up the outbreaks finished so far, on a network of `people`. */
export const summarizeRuns = (runs: EnsembleRun[], people: number): EnsembleSummary => {
    const major = runs.filter((run) => run.everInfected >= MAJOR_OUTBREAK_SHARE * people);
    const peaks = major.map((run) => run.infected.reduce((peak, infected, day) => (infected > run.infected[peak] ? day : peak), 0));
    return {
        runs: runs.length,
        fizzled: runs.length ? 1 - major.length / runs.length : 0,
        ongoing: runs.length ? runs.filter((run) => run.ongoing).length / runs.length : 0,
        major: major.length
            ? {
                  bands: bandsOf(major),
                  everInfected: spreadOf(major.map((run) => run.everInfected / people)),
                  peak: spreadOf(major.map((run, k) => run.infected[peaks[k]] / people)),
                  peakDay: spreadOf(peaks),
                  deaths: spreadOf(major.map((run) => run.deaths)),
              }
            : null,
    };
};
