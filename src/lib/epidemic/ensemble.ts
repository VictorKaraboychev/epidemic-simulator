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
    /** Its replay number and who started infected: enough to play it again (`watchRun`). */
    run: number;
    indexCases: number[];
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
        run,
        indexCases: first.indexCases,
        infected: Uint32Array.from([first.infected, ...last.days.map((day) => day.infected)]),
        everInfected: last.everInfected,
        deaths: last.counts[deathsIn],
        ongoing: last.infected > 0,
    };
};

/** The first day the most people were infected. */
export const peakDayOf = ({ infected }: Pick<EnsembleRun, "infected">) => infected.reduce((peak, count, day) => (count > infected[peak] ? day : peak), 0);

/** Whether an outbreak took off, rather than fizzling out among a few people. */
export const tookOff = (run: Pick<EnsembleRun, "everInfected">, people: number) => run.everInfected >= MAJOR_OUTBREAK_SHARE * people;

export interface EnsembleSummary {
    /** The outbreaks it covers. */
    runs: EnsembleRun[];
    /** How many took off, and how many were still going after `ENSEMBLE_YEARS`, when they were stopped. */
    tookOff: number;
    ongoing: number;
    /** Over those that took off; null if none did. */
    major: { everInfected: Spread; peak: Spread; peakDay: Spread; deaths: Spread } | null;
}

/** Sums up the outbreaks finished so far, on a network of `people`. */
export const summarizeRuns = (runs: EnsembleRun[], people: number): EnsembleSummary => {
    const major = runs.filter((run) => tookOff(run, people));
    const peakDays = major.map(peakDayOf);
    return {
        runs: [...runs],
        tookOff: major.length,
        ongoing: runs.filter((run) => run.ongoing).length,
        major: major.length
            ? {
                  everInfected: spreadOf(major.map((run) => run.everInfected / people)),
                  peak: spreadOf(major.map((run, k) => run.infected[peakDays[k]] / people)),
                  peakDay: spreadOf(peakDays),
                  deaths: spreadOf(major.map((run) => run.deaths)),
              }
            : null,
    };
};
