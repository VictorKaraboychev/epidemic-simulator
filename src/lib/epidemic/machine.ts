/**
 * The simulator's state as a pure reducer, so every transition is explicit and testable.
 *
 * Phases:
 * - `setup`: day 0, paused. Presets, sliders, toggles and clicking people shape the run.
 * - `running`: days advance.
 * - `paused`: stopped mid-run.
 * - `finished`: the outbreak is over (or the visitor paused between runs).
 * - `intermission`: the outbreak is over and auto run will start the next one after a pause.
 *
 * The working simulation lives in the engine (a worker); this state holds the setup, the phase, the network's
 * geometry and the latest day (`frame`) with its history. Anything that changes the people, contacts or initial
 * infected gives the setup a new `runKey`, and the hook asks the engine for a fresh run.
 */
import { type Group, type History, Pathogen, type PathogenId, appendDay, populationGroup, solveTransmission, startHistory } from "epidemic-engine/advanced";
import { type NetworkConfig, effectivePopulation, networkKey } from "./catalog";
import type { Frame, NetworkInfo } from "./engine";
import {
    DEFAULT_DAYS_PER_SECOND,
    PARAMETERS,
    PRESET_PARAMS,
    type SimulationParam,
    type SimulationSetup,
    diseaseParams,
    effectiveFeatures,
    fatalityOf,
    modelOf,
    modelParams,
    vaccinatedOf,
    vaccineParams,
} from "./simulation-config";

export type Phase = "setup" | "running" | "paused" | "finished" | "intermission";

export interface SimulationState {
    setup: SimulationSetup;
    phase: Phase;
    /** Simulated days a second. */
    speed: number;
    /** True once the visitor has touched a control. Until then, setup changes (e.g. a new layout) keep it playing. */
    interacted: boolean;
    /** Start playing as soon as the next run is set up (auto run, Play on a finished run). */
    resume: boolean;
    /** Bumped by changes that restart the run without changing the network or initial infected (preset, population). */
    restarts: number;
    network: NetworkInfo | null;
    run: { frame: Frame; history: History } | null;
    /** The initial infected were picked by hand (or came with a link), not drawn for an outbreak being watched. */
    casesPicked: boolean;
    /** The engine stopped working (it couldn't load, or crashed): nothing runs until a retry builds the network again. */
    failed: boolean;
    /** How many times the visitor has retried after a failure. */
    retries: number;
}

export type SimulationAction =
    | { type: "setParam"; key: SimulationParam; value: number }
    | { type: "choosePreset"; id: PathogenId | null }
    | { type: "choosePopulation"; id: Group }
    | { type: "setSuperspreaders"; enabled: boolean }
    | { type: "setAutoRun"; enabled: boolean; seed: number }
    | { type: "setSpeed"; speed: number }
    | { type: "setFeature"; feature: "waning" | "vaccination"; enabled: boolean }
    | { type: "setPeople"; people: number }
    | { type: "togglePlay" }
    | { type: "reset" }
    | { type: "newNetwork"; seed: number }
    | { type: "nextRun"; seed: number }
    | { type: "toggleIndexCase"; node: number }
    | { type: "watchRun"; run: number; indexCases: number[] }
    | { type: "networkBuilt"; network: NetworkInfo }
    | { type: "runStarted"; frame: Frame }
    | { type: "dayStepped"; frame: Frame }
    | { type: "engineFailed" }
    | { type: "retry" };

export const initialState = (setup: SimulationSetup, startPaused: boolean): SimulationState => ({
    setup,
    phase: startPaused ? "setup" : "running",
    speed: DEFAULT_DAYS_PER_SECOND,
    interacted: false,
    resume: false,
    restarts: 0,
    network: null,
    run: null,
    casesPicked: setup.indexCases !== null,
    failed: false,
    retries: 0,
});

/** The network this setup needs. */
export const networkConfigOf = (setup: SimulationSetup, layout: NetworkConfig["layout"]): NetworkConfig => ({
    seed: setup.seed,
    layout,
    population: setup.people,
    contacts: setup.params.contacts,
    contactVariation: effectiveFeatures(setup).superspreading,
});

/** Equal keys mean the same run: same network, initial infected, replay number and restarts. */
export const runKeyOf = (state: SimulationState, config: NetworkConfig) =>
    [
        networkKey(config),
        modelOf(state.setup).id,
        state.setup.indexCases?.join(",") ?? `#${state.setup.params.initialCases}`,
        // Vaccine settings decide who is protected from day 0, so they make a new run.
        effectiveFeatures(state.setup).vaccination
            ? `v${vaccinatedOf(state.setup)}@${state.setup.params.vaccineEfficacy}@${state.setup.params.vaccineHalfLife}`
            : "",
        state.setup.run,
        state.restarts,
    ].join("|");

/** Parameters whose change starts a new run (the rest apply from the next day). */
const NEW_RUN_PARAMS: SimulationParam[] = ["contacts", "vaccineCoverage", "vaccineEfficacy", "vaccineHalfLife"];

/** A fresh setup, paused and waiting for Play. */
const toSetup = (state: SimulationState, setup: SimulationSetup): SimulationState => ({ ...state, setup, phase: "setup", interacted: true, resume: false });

/** A fresh run of the same setup with new luck, playing as soon as it is ready. */
const replay = (state: SimulationState, setup = state.setup): SimulationState => ({ ...state, setup: { ...setup, run: setup.run + 1 }, resume: true });

const canPlay = (state: SimulationState) => (state.run?.frame.infected ?? 0) > 0;

/**
 * What a setup runs with: the transmission rate (a preset's solved for its R₀ on this network; Custom's from the
 * slider) and, with superspreading, the dispersion individual infectiousness needs for the target k on this network
 * (see the engine's `solveTransmission`). Before the network exists, the setup's own values stand in.
 */
export const runInputs = (setup: SimulationSetup, network: Pick<NetworkInfo, "reproduction"> | null): { beta: number; dispersion: number } => {
    const target = setup.params.dispersion;
    if (!network) return { beta: setup.params.beta, dispersion: target };
    const preset = setup.presetId ? Pathogen.get(setup.presetId) : null;
    const superspreading = effectiveFeatures(setup).superspreading;
    const solved = solveTransmission({
        model: modelOf(setup),
        params: modelParams(setup.params, setup.params.beta),
        reproduction: network.reproduction,
        r0: preset ? preset.values.r0.value : null,
        dispersion: superspreading ? target : null,
        range: PARAMETERS.beta,
    });
    return { beta: solved.beta, dispersion: solved.dispersion ?? target };
};

/** The transmission rate in effect (see `runInputs`). */
const effectiveBeta = (setup: SimulationSetup, network: NetworkInfo | null) => runInputs(setup, network).beta;

export const simulationReducer = (state: SimulationState, action: SimulationAction): SimulationState => {
    const next = reduce(state, action);
    // Anything that goes back to drawing the initial infected forgets the pick.
    return next.casesPicked && next.setup.indexCases === null ? { ...next, casesPicked: false } : next;
};

const reduce = (state: SimulationState, action: SimulationAction): SimulationState => {
    const { setup } = state;
    const beta = () => effectiveBeta(setup, state.network);
    switch (action.type) {
        case "setParam": {
            if (action.value === (action.key === "beta" ? beta() : setup.params[action.key])) return state;
            // Changing a preset's parameter by hand leaves the preset, keeping its transmission rate as the custom one.
            const leavesPreset = setup.presetId !== null && PRESET_PARAMS.includes(action.key);
            const params = { ...setup.params, ...(leavesPreset ? { beta: beta() } : {}), [action.key]: action.value };
            const next = { ...setup, params, presetId: leavesPreset ? null : setup.presetId };
            if (action.key === "initialCases") return toSetup(state, { ...next, indexCases: null });
            // Contacts rebuild the network and vaccine settings change who is protected from day 0 (both a new run); the
            // rest take effect on the next day.
            return NEW_RUN_PARAMS.includes(action.key) ? toSetup(state, next) : { ...state, setup: next, interacted: true };
        }
        case "choosePreset": {
            if (!action.id) return { ...state, setup: { ...setup, presetId: null, params: { ...setup.params, beta: beta() } }, interacted: true };
            const preset = Pathogen.get(action.id);
            const params = { ...setup.params, ...diseaseParams(preset, setup.populationId) };
            return { ...toSetup(state, { ...setup, presetId: action.id, params }), restarts: state.restarts + 1 };
        }
        case "choosePopulation": {
            const preset = setup.presetId ? Pathogen.get(setup.presetId) : null;
            // "All", or a group this disease has data for.
            if (!preset || (action.id !== "all" && !populationGroup(preset, action.id)) || action.id === effectivePopulation(preset, setup.populationId))
                return state;
            // The group sets who dies (everyone: by their ages) and, with vaccination, how many are vaccinated.
            const next = {
                ...setup,
                populationId: action.id,
                params: { ...setup.params, ifr: fatalityOf(preset, action.id), ...vaccineParams(preset, action.id) },
            };
            return { ...toSetup(state, next), restarts: state.restarts + 1 };
        }
        case "setSuperspreaders":
            return toSetup(state, { ...setup, superspreaders: action.enabled });
        case "setAutoRun": {
            const next = { ...state, setup: { ...setup, autoRun: action.enabled }, interacted: true };
            // Turning auto run on while a finished run is showing starts the next one (on a new seed) right away.
            if (action.enabled && state.phase === "finished" && (state.run?.frame.day ?? 0) > 0) {
                return { ...next, setup: { ...next.setup, seed: action.seed, indexCases: null, run: 0 }, resume: true };
            }
            if (!action.enabled && state.phase === "intermission") return { ...next, phase: "finished" };
            return next;
        }
        case "setSpeed":
            return { ...state, speed: Math.max(1, Math.round(action.speed)) };
        case "setFeature":
            return action.enabled === setup[action.feature] ? state : toSetup(state, { ...setup, [action.feature]: action.enabled });
        case "setPeople":
            // A new population is a new network: hand-picked people don't carry over.
            return action.people === setup.people ? state : toSetup(state, { ...setup, people: action.people, indexCases: null });
        case "togglePlay": {
            const interacted = { ...state, interacted: true };
            if (state.phase === "running") return { ...interacted, phase: "paused", resume: false };
            if (state.phase === "intermission") return { ...interacted, phase: "finished" };
            // Playing a finished run replays it from the same initial infected.
            if (state.phase === "finished") return replay(interacted);
            return canPlay(state) ? { ...interacted, phase: "running" } : state;
        }
        case "reset":
            return { ...replay(toSetup(state, setup)), resume: false };
        case "newNetwork":
            return toSetup(state, { ...setup, seed: action.seed, indexCases: null, run: 0 });
        case "nextRun":
            return { ...state, setup: { ...setup, seed: action.seed, indexCases: null, run: 0 }, resume: true };
        case "toggleIndexCase": {
            const frame = state.run?.frame;
            if (state.phase !== "setup" || !frame) return state;
            const isIndex = frame.indexCases.includes(action.node);
            if (!isIndex && frame.indexCases.length >= PARAMETERS.initialCases.max) return state;
            const indexCases = isIndex ? frame.indexCases.filter((node) => node !== action.node) : [...frame.indexCases, action.node];
            return { ...toSetup(state, { ...setup, indexCases, params: { ...setup.params, initialCases: indexCases.length } }), casesPicked: true };
        }
        case "watchRun": {
            // One of many outbreaks (see `ensemble.ts`), played from the start: the same luck and initial infected.
            const { run, indexCases } = action;
            const watched = { ...setup, run, indexCases, autoRun: false, params: { ...setup.params, initialCases: indexCases.length } };
            return { ...toSetup(state, watched), restarts: state.restarts + 1, resume: true };
        }
        case "networkBuilt":
            return { ...state, network: action.network, failed: false };
        case "runStarted": {
            const { frame } = action;
            const keepPlaying = state.resume || (!state.interacted && state.phase === "running");
            return {
                ...state,
                resume: false,
                // The run picks its own initial infected from the seed, so keep the slider in step with them.
                setup:
                    setup.indexCases === null && setup.params.initialCases !== frame.indexCases.length
                        ? { ...setup, params: { ...setup.params, initialCases: frame.indexCases.length } }
                        : setup,
                phase: keepPlaying && frame.infected > 0 ? "running" : "setup",
                run: { frame, history: startHistory(frame.counts, frame.infected) },
            };
        }
        case "dayStepped": {
            if (!state.run || action.frame.runKey !== state.run.frame.runKey) return state;
            const { frame } = action;
            // A tick can advance several days; each one goes into the history.
            const history = frame.days.reduce((current, day) => appendDay(current, day.counts, day.infected), state.run.history);
            const over = frame.infected === 0;
            const phase = over && state.phase === "running" ? (setup.autoRun ? "intermission" : "finished") : state.phase;
            return { ...state, phase, run: { frame, history } };
        }
        case "engineFailed":
            // The network and run went with the engine; a run that was playing starts again after a retry.
            return { ...state, failed: true, network: null, run: null, resume: state.resume || state.phase === "running" || state.phase === "intermission" };
        case "retry":
            return { ...state, failed: false, retries: state.retries + 1 };
    }
};
