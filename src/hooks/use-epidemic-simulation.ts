import { useEffect, useEffectEvent, useMemo, useReducer, useState } from "react";
import {
    type EarlyGrowth,
    type Group,
    Pathogen,
    type PathogenId,
    availableFeatures,
    calibrateTheory,
    compileModel,
    deterministicCurve,
    estimateR0,
    shiftTheory,
    theoryEndDay,
    treeCurve,
    withStagesScaled,
} from "epidemic-engine/advanced";
import { effectivePopulation, networkKey, randomSeed } from "@/lib/epidemic/catalog";
import type { Frame } from "@/lib/epidemic/engine";
import { createEngineClient } from "@/lib/epidemic/engine-client";
import type { EnsembleRequest, EnsembleRun } from "@/lib/epidemic/ensemble";
import { initialState, runInputs, runKeyOf, simulationReducer } from "@/lib/epidemic/machine";
import {
    BEHIND_SHARE,
    LOOP_PAUSE_MS,
    MAX_THEORY_DAYS,
    MIN_CHART_DAYS,
    type NetworkLayout,
    PARAMETERS,
    type RateSample,
    type SimulationParam,
    type SimulationSetup,
    agePathogenOf,
    effectiveFeatures,
    maxStepDays,
    measureRate,
    modelOf,
    modelParams,
    resolveSetup,
    takeDays,
    tickTiming,
    vaccinatedOf,
} from "@/lib/epidemic/simulation-config";

interface UseEpidemicSimulationOptions {
    /** World size the network is built in (the view scales it to the screen). */
    layout: Pick<NetworkLayout, "width" | "height">;
    /** Ticks only while visible. */
    visible: boolean;
    /** Start paused (reduced motion, or a shared setup the visitor should see before it runs). */
    startPaused: boolean;
    /** Settings to start from (e.g. parsed from the URL). Missing ones use the defaults. */
    initialSetup?: Partial<SimulationSetup>;
}

/** One frame at 60 a second (milliseconds). */
const FRAME_MS = 1000 / 60;
/** How often the measured pace is passed on (milliseconds). */
const RATE_REPORT_MS = 250;

/** The chart's x-axis span: until the theory predicts 0 infected (the simulation extends it if it runs longer). */
const chartSpan = (theoryEnd: number) => Math.max(MIN_CHART_DAYS, theoryEnd);

/** Wait this long after settings change before measuring early growth (a slider being dragged settles first). */
const GROWTH_DELAY_MS = 200;
/** Days of the reference curve computed while timing it (enough to pass the growth window). */
const CALIBRATION_DAYS = 400;

/** Before the network is built: no one can be infected yet. */
const NO_NETWORK = treeCurve(0);

/**
 * State and actions for the interactive simulation. Transitions live in a pure reducer (`src/lib/epidemic/machine.ts`);
 * the epidemic itself runs in a `SimulationEngine`, in a Web Worker where available. This hook wires them together:
 * it asks the engine for a network and a run whenever the setup needs new ones, and for more days on every tick.
 */
export const useEpidemicSimulation = ({ layout, visible, startPaused, initialSetup }: UseEpidemicSimulationOptions) => {
    const [state, dispatch] = useReducer(simulationReducer, undefined, () => initialState(resolveSetup(initialSetup, startPaused), startPaused));
    const [client] = useState(() => createEngineClient(() => dispatch({ type: "engineFailed" })));
    useEffect(() => () => client.dispose(), [client]);

    const { setup, phase, network, run, speed, failed, retries } = state;

    // Explicitly memoized: its identity triggers a (re)build, so it must only change with the network's inputs.
    const { seed, people: population } = setup;
    const features = effectiveFeatures(setup);
    const contactVariation = features.superspreading;
    const { contacts } = setup.params;
    const { width, height } = layout;
    const networkConfig = useMemo(
        () => ({ seed, layout: { width, height }, population, contacts, contactVariation }),
        [seed, width, height, population, contacts, contactVariation],
    );
    const model = modelOf(setup);
    const runKey = runKeyOf(state, networkConfig);
    const networkReady = network?.key === networkKey(networkConfig);
    const currentRun = run?.frame.runKey === runKey ? run : null;

    /*
     * ─── Derived numbers ───
     * The React Compiler caches objects and elements it creates, not the results of plain calls, so the costly ones
     * (R₀ solves, the theory curve) are memoized explicitly: otherwise they would rerun on every simulated day.
     */

    const preset = setup.presetId ? Pathogen.get(setup.presetId) : null;
    const reproduction = network?.reproduction ?? NO_NETWORK;
    // The solve (β, and superspreading's individual dispersion) is costly: memoized on what it reads.
    const inputs = useMemo(() => runInputs(setup, network), [setup, network]);
    const beta = inputs.beta;
    // Explicitly memoized: an effect dependency (a new object would restart the tick).
    const params = useMemo(() => ({ ...setup.params, beta }), [setup.params, beta]);
    // What the engine and the theory run with: as shown, but with superspreading's dispersion split from the network's.
    const runParams = useMemo(() => ({ ...params, dispersion: inputs.dispersion }), [params, inputs.dispersion]);
    const r0 = useMemo(
        () => estimateR0(model, modelParams(runParams, beta, contactVariation), reproduction),
        [model, runParams, beta, contactVariation, reproduction],
    );
    const maxR0 = useMemo(
        () => estimateR0(model, modelParams(runParams, PARAMETERS.beta.max, contactVariation), reproduction),
        [model, runParams, contactVariation, reproduction],
    );
    const people = network?.count ?? population;
    const initialCases = currentRun ? currentRun.history.infected[0] : setup.params.initialCases;
    const vaccinated = vaccinatedOf(setup);
    const agePathogen = agePathogenOf(setup);
    // The reference curve's timing, matched to this network: how fast outbreaks grow on it early on, measured by the
    // engine (see `growth.ts`). While settings change, the last measurement on this network stands in.
    const [growth, setGrowth] = useState<{ key: string; network: string; value: EarlyGrowth | null } | null>(null);
    const featureKey = `${features.exposed}${features.waning}${features.superspreading}${features.vaccination}`;
    const growthKey = networkReady ? JSON.stringify([network!.key, runParams, beta, featureKey, initialCases, vaccinated, agePathogen, setup.seed]) : null;
    const measureGrowth = useEffectEvent((key: string, networkId: string, isStale: () => boolean) => {
        client
            .measureGrowth({ features: effectiveFeatures(setup), params: runParams, beta, seed: setup.seed, initialCases, vaccinated, agePathogen })
            .then((value) => !isStale() && setGrowth({ key, network: networkId, value }))
            // Without it the reference curve just isn't timed to the network.
            .catch(() => {});
    });
    useEffect(() => {
        if (!growthKey || !network) return;
        let stale = false;
        // Debounced: dragging a slider measures once it settles, not at every step.
        const timer = setTimeout(() => measureGrowth(growthKey, network.key, () => stale), GROWTH_DELAY_MS);
        return () => {
            stale = true;
            clearTimeout(timer);
        };
    }, [growthKey, network]);
    const timing = growth && growth.network === network?.key ? growth.value : null;
    const theory = useMemo(() => {
        const theoryParams = modelParams(runParams, beta, contactVariation);
        const curve = (scale: number, days: number) =>
            deterministicCurve(model, withStagesScaled(theoryParams, scale), r0, people, initialCases, days, vaccinated);
        if (!timing) return curve(1, MAX_THEORY_DAYS);
        const compiled = compileModel(model);
        const neverInfected = [0, ...(model.vaccinatedEntry ? [compiled.indexOf[model.vaccinatedEntry]] : [])];
        const { scale, shift } = calibrateTheory((s) => curve(s, CALIBRATION_DAYS), neverInfected, initialCases, timing);
        return shiftTheory(curve(scale, MAX_THEORY_DAYS), shift);
    }, [model, runParams, beta, contactVariation, r0, people, initialCases, vaccinated, timing]);
    const chartDays = chartSpan(theoryEndDay(theory));

    /* ─── Engine ─── */

    useEffect(() => {
        let stale = false;
        client
            .configure(networkConfig)
            .then((info) => !stale && dispatch({ type: "networkBuilt", network: info }))
            .catch(() => !stale && dispatch({ type: "engineFailed" }));
        return () => {
            stale = true;
        };
        // `retries`: build it again after a failure.
    }, [client, networkConfig, retries]);

    // A new run whenever the run key changes (the setup's current values are read when it starts).
    const startRun = useEffectEvent((onFrame: (frame: Frame) => void, onFail: () => void) => {
        client
            .start({
                runKey,
                features,
                seed: setup.seed,
                run: setup.run,
                indexCases: setup.indexCases,
                count: setup.params.initialCases,
                vaccinated: vaccinatedOf(setup),
                params: runParams,
                beta,
                agePathogen,
            })
            .then(onFrame)
            .catch(onFail);
    });
    useEffect(() => {
        if (!networkReady) return;
        let stale = false;
        startRun(
            (frame) => !stale && dispatch({ type: "runStarted", frame }),
            () => !stale && dispatch({ type: "engineFailed" }),
        );
        return () => {
            stale = true;
        };
    }, [runKey, networkReady]);

    // The run loop while playing and on screen, on animation frames: a clock owes days at the speed's pace, and a step
    // takes the whole days owed whenever the last step is back, so the pace holds (several days a step when frames
    // can't keep up, but no more than keep the network moving). One step in flight at a time; it doesn't wait for React.
    const runReady = currentRun !== null;
    // The pace actually reached (days a second), measured from the frames as they arrive: null while not playing.
    const [actualSpeed, setActualSpeed] = useState<number | null>(null);
    useEffect(() => {
        if (phase !== "running" || !visible || !runReady) return;
        const timing = tickTiming(speed);
        const samples: RateSample[] = [];
        let reported = 0;
        let stale = false;
        let inFlight = false;
        // How long the last step took, from asking for it to having it back (and the page free to take it).
        let lastStep: { days: number; ms: number } | null = null;
        let owed = 0;
        let last = performance.now();
        let request = 0;
        const step = (now: number) => {
            owed += (now - last) / timing.dayMs;
            last = now;
            if (inFlight || owed < 1) return;
            const { days, owed: carried } = takeDays(owed, { ...timing, maxDays: maxStepDays(timing, lastStep) });
            owed = carried;
            inFlight = true;
            const asked = performance.now();
            client
                .step({ runKey, params: runParams, beta, days, agePathogen })
                .then((frame) => {
                    inFlight = false;
                    if (!frame || stale) return;
                    const time = performance.now();
                    lastStep = { days, ms: time - asked };
                    // Falling behind: ask for the next step before drawing this one, so the two overlap.
                    if (lastStep.ms > FRAME_MS && frame.infected > 0) step(time);
                    dispatch({ type: "dayStepped", frame });
                    const rate = measureRate(samples, { time, day: frame.day });
                    // A few readings a second are plenty to read.
                    if (rate !== null && time - reported >= RATE_REPORT_MS) {
                        reported = time;
                        setActualSpeed(rate);
                    }
                })
                .catch(() => !stale && dispatch({ type: "engineFailed" }));
        };
        const loop = (now: number) => {
            request = requestAnimationFrame(loop);
            step(now);
        };
        request = requestAnimationFrame(loop);
        return () => {
            stale = true;
            cancelAnimationFrame(request);
            setActualSpeed(null);
        };
    }, [client, phase, visible, runReady, runKey, runParams, beta, agePathogen, speed]);

    // Between runs with auto run: a pause, then a new seed (new people, contacts and initial infected).
    useEffect(() => {
        if (phase !== "intermission" || !visible) return;
        const timeout = window.setTimeout(() => dispatch({ type: "nextRun", seed: randomSeed() }), LOOP_PAUSE_MS);
        return () => window.clearTimeout(timeout);
    }, [phase, visible]);

    /* ─── Actions: stable, since they only dispatch ─── */

    const actions = useMemo(
        () => ({
            setParam: (key: SimulationParam, value: number) => dispatch({ type: "setParam", key, value }),
            choosePreset: (id: PathogenId | null) => dispatch({ type: "choosePreset", id }),
            choosePopulation: (id: Group) => dispatch({ type: "choosePopulation", id }),
            setSuperspreaders: (enabled: boolean) => dispatch({ type: "setSuperspreaders", enabled }),
            setAutoRun: (enabled: boolean) => dispatch({ type: "setAutoRun", enabled, seed: randomSeed() }),
            setSpeed: (daysPerSecond: number) => dispatch({ type: "setSpeed", speed: daysPerSecond }),
            setFeature: (feature: "waning" | "vaccination", enabled: boolean) => dispatch({ type: "setFeature", feature, enabled }),
            setPeople: (people: number) => dispatch({ type: "setPeople", people }),
            togglePlay: () => dispatch({ type: "togglePlay" }),
            reset: () => dispatch({ type: "reset" }),
            /** Plays one of many outbreaks from the start. */
            watchRun: ({ run, indexCases }: Pick<EnsembleRun, "run" | "indexCases">) => dispatch({ type: "watchRun", run, indexCases }),
            /** Starts the engine again after it failed. */
            retry: () => dispatch({ type: "retry" }),
            newNetwork: () => dispatch({ type: "newNetwork", seed: randomSeed() }),
            toggleIndexCase: (node: number) => dispatch({ type: "toggleIndexCase", node }),
        }),
        [],
    );

    // The settings panels' view: built only from settings, so the React Compiler keeps the same object while a run
    // plays (only the run changes each day) and the panels, with their many sliders, skip re-rendering.
    const { presetId, waning, superspreaders, vaccination, populationId } = setup;
    const settings = {
        setup,
        preset,
        /** The parameters in effect (a preset's transmission rate solved for its R₀). */
        params,
        /** Model features in effect, and the ones the chosen disease has published values for. */
        features: effectiveFeatures({ presetId, waning, superspreaders, vaccination }),
        availableFeatures: availableFeatures(preset),
        /** The population group in effect: the chosen one if the disease has data for it, else everyone ("all"). */
        populationGroup: effectivePopulation(preset, populationId),
        /** Highest R₀ this network can reach at the current infectious periods. */
        maxR0,
        ...actions,
    };

    const frame = currentRun?.frame ?? null;
    const history = currentRun?.history ?? null;
    const finished = phase === "finished" || phase === "intermission";
    // The model in effect for this run (the setup's may have just changed; the run follows when it restarts).
    const dead = model.compartments.findIndex((compartment) => compartment.dead);
    const deaths = frame && currentRun ? frame.counts[dead] : 0;

    /** These settings, for running many outbreaks (see `useEnsemble`): null until the network is ready. */
    const ensemble: EnsembleRequest | null = networkReady
        ? {
              config: networkConfig,
              start: {
                  features,
                  seed: setup.seed,
                  // Not those of an outbreak being watched: each of the others draws its own.
                  indexCases: state.casesPicked ? setup.indexCases : null,
                  count: setup.params.initialCases,
                  vaccinated,
                  params: runParams,
                  beta,
                  agePathogen,
              },
              deathsIn: dead,
          }
        : null;

    return {
        ...settings,
        ensemble,
        /** The settings alone, stable while a run plays: for the settings panels. */
        settings,
        phase,
        /** The compartmental model being run. */
        model,
        /** True once the visitor has touched any control. */
        interacted: state.interacted,
        /** The network's geometry, once the engine has built it. */
        network: networkReady ? network : null,
        /** Today, once the run is set up. */
        frame,
        history,
        playing: phase === "running" || phase === "intermission",
        finished,
        /** True during setup: day 0 and paused. People can only be picked then. */
        editable: phase === "setup",
        /** The engine stopped working: nothing runs until `retry`. */
        failed,
        /** Play needs someone infected, or a finished run to replay. */
        canPlay: (frame?.infected ?? 0) > 0 || (finished && (frame?.day ?? 0) > 0 && (frame?.indexCases.length ?? 0) > 0),
        population: people,
        r0,
        /** Effective reproduction number today: R₀ × the share who can be infected (R₀ until a run is ready). */
        re: frame ? (r0 * frame.susceptible) / Math.max(1, frame.states.length) : r0,
        theory,
        chartDays,
        deaths,
        /** Deaths ÷ everyone ever infected (a lower bound mid-run: some of today's infected will still die). */
        deathShare: frame && frame.everInfected > 0 ? deaths / frame.everInfected : 0,
        /** Simulated days a second: as chosen, and as actually reached while playing (null otherwise). */
        speed,
        actualSpeed,
        /** Playing noticeably slower than chosen (a large network on a slow device). */
        behind: actualSpeed !== null && actualSpeed < speed * BEHIND_SHARE,
        /** Milliseconds per simulated day at this speed (the network's colour changes fit within it). */
        dayMs: tickTiming(speed).dayMs,
    };
};

/** Everything `useEpidemicSimulation` returns: state, derived numbers and actions. */
export type EpidemicSimulation = ReturnType<typeof useEpidemicSimulation>;
/** The settings panels' part: setup, preset, parameters, features and actions, unchanged while a run plays. */
export type SimulationSettings = EpidemicSimulation["settings"];
