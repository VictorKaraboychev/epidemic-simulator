/**
 * The simulation's working state, kept apart from the UI so it can run in a Web Worker (`engine.worker.ts`):
 * building a network of a million people takes a couple of seconds, which would freeze the page on the main thread.
 * The UI sends commands and gets back plain data (network geometry once, as flat arrays, then one `Frame` per day).
 * Days advance in place, so a step costs no copies of the population's state.
 */
import {
    type ChangeLog,
    type CompiledModel,
    type EarlyGrowth,
    EdgeKind,
    type EpidemicState,
    type ModelFeatures,
    type Network,
    Pathogen,
    type PathogenId,
    type Random,
    type Rates,
    type ReproductionCurve,
    type SeirdModel,
    type SeirdModelParams,
    advanceEpidemic,
    compileModel,
    createChangeLog,
    createEpidemic,
    indexCaseOrder,
    infectedCount,
    logChange,
    luckSeed,
    measureEarlyGrowth,
    outbreakSummary,
    ratesFor,
    reproductionCurve,
    seededIndexCases,
    seededRandom,
    seededVaccinated,
    seirdModel,
    takeChanges,
    vaccinationOrder,
} from "epidemic-engine/advanced";
import { fatalityScale } from "./ages";
import { MAX_SUPERSPREADERS, type NetworkConfig, buildSimulationPopulation, dotRadii, networkKey } from "./catalog";
import { LapseTracker } from "./lapses";
import { DEFAULT_PARAMS, type SimulationParams, modelParams } from "./simulation-config";

/** What the view needs of a network, as flat arrays (the contact lists stay with the engine). */
export interface NetworkInfo {
    key: string;
    width: number;
    height: number;
    /** How many people. */
    count: number;
    /** Each person's position and dot radius, in world units. */
    x: Float32Array;
    y: Float32Array;
    r: Float32Array;
    /** Household and neighbourhood contacts as pairs (a, b, a, b…): the links drawn. */
    links: Uint32Array;
    /** Distant contacts as pairs: not drawn (they'd cover the canvas), but an infection along one is drawn faint. */
    distant: Uint32Array;
    /** How many an early case infects at each transmissibility, measured on this network: for R₀. */
    reproduction: ReproductionCurve;
}

/** One day of a run. */
export interface Frame {
    runKey: string;
    /** This frame's number (counting every frame the engine has made), and the one `changed` is relative to (-1: none). */
    id: number;
    basedOn: number;
    /**
     * People whose compartment, infector or waning shade differ from frame `basedOn`: a view that drew that frame only
     * needs to touch these (a few thousand a day, instead of a pass over a million people).
     */
    changed: Int32Array;
    day: number;
    indexCases: number[];
    states: Uint8Array;
    infectedBy: Int32Array;
    /**
     * People per compartment, and carrying the infection. Where protection wanes, those who have lost it count as
     * susceptible, so vaccinated and recovered count only the protected.
     */
    counts: number[];
    infected: number;
    /** People ever infected (counting each person once). */
    everInfected: number;
    /**
     * People who can be infected today, weighted by susceptibility: the susceptible, including those whose protection
     * (after recovery or vaccination) has lapsed. For the effective reproduction number.
     */
    susceptible: number;
    /** Every day this frame advanced over (a tick can cover several), for the history: counts and infected. */
    days: { counts: number[]; infected: number }[];
    /**
     * How far each person has faded towards susceptible (0–255) in compartments where protection wanes (after recovery
     * or vaccination): 0 while protected, most of the way once it has lapsed; 0 elsewhere.
     */
    shade: Uint8Array;
    /** The biggest superspreaders as pairs (person, people infected): see `superspreaders`. */
    superspreaders: Int32Array;
}

export interface StartRequest {
    runKey: string;
    features: ModelFeatures;
    seed: number;
    run: number;
    /** Hand-picked index cases, or null for the first `count` in the seed's order. */
    indexCases: number[] | null;
    count: number;
    /** Without hand-picked ones: draw the index cases from this seed instead, so runs can start with different people. */
    casesSeed?: number;
    /** People vaccinated before the outbreak (the first in the seed's vaccination order who aren't index cases). */
    vaccinated: number;
    /** The parameters in effect at the start, so day 0's frame (who is protected, Rₑ) is right before the first step. */
    params?: SimulationParams;
    beta?: number;
    /** The pathogen whose rates by age decide who dies (`params.ifr` is then the average); null: one rate for everyone. */
    agePathogen?: PathogenId | null;
}

/** What to measure early growth for (see `measureEarlyGrowth`): the run's model, parameters and start. */
export interface GrowthRequest {
    features: ModelFeatures;
    params: SimulationParams;
    beta: number;
    seed: number;
    initialCases: number;
    vaccinated: number;
    /** See `StartRequest`. */
    agePathogen?: PathogenId | null;
}

export interface StepRequest {
    runKey: string;
    params: SimulationParams;
    beta: number;
    days: number;
    /** See `StartRequest`. */
    agePathogen?: PathogenId | null;
}

/** Up to this many people the run summary is counted every frame; beyond, every `SUMMARY_INTERVAL_MS`. */
const SUMMARY_EVERY_FRAME_UP_TO = 100_000;
const SUMMARY_INTERVAL_MS = 250;

/** Mixed into the setup's seed for the quick outbreaks that time the reference curve. */
const GROWTH_SALT = 0x2545f491;

/** Mixed into the network's seed for measuring its reproduction curve. */
const REPRODUCTION_SALT = 0x3c6ef372;

/** People whose protection has lapsed are drawn this far (of 255) towards the susceptible colour. */
const LAPSED_SHADE = 208;

/** The network's drawn links and distant contacts, as flat pairs. */
const edgePairs = (network: Network) => {
    let distantCount = 0;
    for (const kind of network.edgeKind) if (kind === EdgeKind.Distant) distantCount++;
    const links = new Uint32Array(2 * (network.edgeKind.length - distantCount));
    const distant = new Uint32Array(2 * distantCount);
    let [linkAt, distantAt] = [0, 0];
    for (let e = 0; e < network.edgeKind.length; e++) {
        if (network.edgeKind[e] === EdgeKind.Distant) {
            distant[distantAt++] = network.edgeA[e];
            distant[distantAt++] = network.edgeB[e];
        } else {
            links[linkAt++] = network.edgeA[e];
            links[linkAt++] = network.edgeB[e];
        }
    }
    return { links, distant };
};

/** `count` different people with at least one contact, drawn from `seed` (quicker than ordering everyone to take a few). */
const drawCases = (network: Network, count: number, seed: number) => {
    const random = seededRandom(seed);
    const cases = new Set<number>();
    for (let attempt = 0; cases.size < count && attempt < 1000 * count; attempt++) {
        const person = Math.floor(random() * network.count);
        if (network.offsets[person + 1] > network.offsets[person]) cases.add(person);
    }
    return [...cases];
};

const NO_EDGES = { edgeA: new Int32Array(0), edgeB: new Int32Array(0), edgeKind: new Uint8Array(0) };
/** The network without its edge list: runs only read each person's contacts, and the list is half its memory. */
const withoutEdges = (network: Network): Network => ({ ...network, ...NO_EDGES });

export class SimulationEngine {
    private model: SeirdModel = seirdModel({ exposed: false, waning: false, vaccination: false });
    private superspreading = false;
    private compiled: CompiledModel = compileModel(this.model) as CompiledModel;
    private network: Network | null = null;
    private population = 0;
    /** Each person's age. */
    private ages: Uint8Array = new Uint8Array(0);
    /** Each person's fatality relative to the average for a pathogen (kept until the network or pathogen changes). */
    private scale: { pathogen: PathogenId; values: Float32Array } | null = null;
    private state: EpidemicState | null = null;
    private random: Random = Math.random;
    private runKey = "";
    /** The parameters of the latest step (for the waning shade and counts), and their rates. */
    private params = modelParams({ ...DEFAULT_PARAMS }, DEFAULT_PARAMS.beta);
    private rates: Rates = ratesFor(this.model, this.params);
    /** The last frame made, and who has changed since (logged by the simulation as it moves people). */
    private frameId = -1;
    private log: ChangeLog | null = null;
    /** Whose protection has lapsed (null without waning protection), the settings it wanes by, and one day's changes for it. */
    private lapses: LapseTracker | null = null;
    private waningKey = "";
    private dayLog: ChangeLog | null = null;
    /** True until the first frame of a run is made: that one is listed whole (no change list). */
    private fresh = true;
    /** The last run summary (the biggest superspreaders), and when it was counted. */
    private summary: ReturnType<typeof outbreakSummary> | null = null;
    private summaryAt = 0;
    /** Seeded orders (index cases, vaccination) by seed and kind: a million-person shuffle is worth keeping. */
    private readonly orders = new Map<string, number[]>();

    private order(kind: "index" | "vaccination", seed: number) {
        const key = `${kind}:${seed}`;
        let order = this.orders.get(key);
        if (!order) {
            if (this.orders.size > 8) this.orders.clear();
            order = kind === "index" ? indexCaseOrder(seed, this.population) : vaccinationOrder(seed, this.population);
            this.orders.set(key, order);
        }
        return order;
    }

    /** The model's rates, with each person's own fatality where `pathogen` has it by age (null: the same for everyone). */
    private ratesFor(model: SeirdModel, params: SeirdModelParams, pathogen: PathogenId | null = null): Rates {
        if (pathogen && this.scale?.pathogen !== pathogen) this.scale = { pathogen, values: fatalityScale(Pathogen.get(pathogen), this.ages) };
        return { ...ratesFor(model, params), fatalityScale: pathogen ? this.scale!.values : null };
    }

    /** Builds the network for `config`, and returns what the view needs of it (fresh arrays: hand them over, don't copy). */
    configure(config: NetworkConfig): NetworkInfo {
        const network = this.populate(config);
        const info = {
            key: networkKey(config),
            width: network.width,
            height: network.height,
            count: network.count,
            x: Float32Array.from(network.x),
            y: Float32Array.from(network.y),
            r: dotRadii(config, network.count),
            ...edgePairs(network),
            reproduction: reproductionCurve(network, seededRandom(config.seed ^ REPRODUCTION_SALT)),
        };
        this.network = withoutEdges(network);
        return info;
    }

    /** Builds the people for `config` for runs nobody watches: like `configure`, without what the view needs. */
    prepare(config: NetworkConfig) {
        this.network = withoutEdges(this.populate(config));
    }

    /** Builds the people for `config` (network and ages), and forgets the last ones and their run. */
    private populate(config: NetworkConfig) {
        // Let go of the old network first, so the two are never both in memory.
        this.network = null;
        this.state = null;
        this.lapses = null;
        this.scale = null;
        this.runKey = "";
        this.orders.clear();
        const { network, ages } = buildSimulationPopulation(config);
        this.ages = ages!;
        this.population = network.count;
        return network;
    }

    /** A fresh run at day 0 on the current network. */
    start({ runKey, features, seed, run, indexCases, count, casesSeed, vaccinated, params, beta, agePathogen }: StartRequest): Frame {
        const network = this.requireNetwork();
        const cases =
            indexCases ?? (casesSeed === undefined ? seededIndexCases(this.order("index", seed), network, count) : drawCases(network, count, casesSeed));
        const vaccinatedPeople = features.vaccination ? seededVaccinated(this.order("vaccination", seed), cases, vaccinated) : [];
        this.model = seirdModel(features);
        this.superspreading = features.superspreading;
        this.compiled = compileModel(this.model) as CompiledModel;
        this.random = seededRandom(luckSeed(seed, run));
        this.state = createEpidemic(this.model, network, cases, vaccinatedPeople, this.random);
        if (this.log?.stamp.length !== network.count) this.log = createChangeLog(network.count);
        takeChanges(this.log);
        this.fresh = true;
        this.runKey = runKey;
        if (params) this.params = modelParams(params, beta ?? params.beta, this.superspreading);
        this.rates = this.ratesFor(this.model, this.params, agePathogen);
        const log = this.log;
        this.waningKey = this.waningKeyOf();
        this.lapses = this.compiled.waning.some(Boolean)
            ? new LapseTracker(this.compiled, this.state, this.rates.susceptibilityByDay, LAPSED_SHADE, (person) => logChange(log, person))
            : null;
        if (this.lapses && this.dayLog?.stamp.length !== network.count) this.dayLog = createChangeLog(network.count);
        return this.frame();
    }

    /**
     * How outbreaks with these settings grow early on this network (null if it's too small to tell), to time the
     * reference curve to it. Seeded from the setup's seed, so the same setup always gets the same reference.
     */
    measureGrowth({ features, params, beta, seed, initialCases, vaccinated, agePathogen }: GrowthRequest): EarlyGrowth | null {
        const network = this.requireNetwork();
        const model = seirdModel(features);
        const rates = this.ratesFor(model, modelParams(params, beta, features.superspreading), agePathogen);
        const vaccinatedPeople = features.vaccination ? seededVaccinated(this.order("vaccination", seed), [], vaccinated) : [];
        return measureEarlyGrowth(
            model,
            compileModel(model) as CompiledModel,
            network,
            rates,
            initialCases,
            vaccinatedPeople,
            seededRandom(seed ^ GROWTH_SALT),
        );
    }

    /** Advances the current run by `days` (stopping early if it ends). Null if `runKey` isn't the current run. */
    step({ runKey, params, beta, days, agePathogen }: StepRequest): Frame | null {
        if (runKey !== this.runKey || !this.state) return null;
        const network = this.requireNetwork();
        this.params = modelParams(params, beta, this.superspreading);
        const rates = this.ratesFor(this.model, this.params, agePathogen);
        this.rates = rates;
        if (this.lapses && this.waningKey !== this.waningKeyOf()) {
            this.waningKey = this.waningKeyOf();
            this.lapses.setTables(rates.susceptibilityByDay);
        }
        const advanced: Frame["days"] = [];
        for (let day = 0; day < days && infectedCount(this.compiled, this.state.counts) > 0; day++) {
            this.state = advanceEpidemic(this.model, network, this.state, rates, this.random, this.lapses ? this.dayLog! : this.log!);
            if (this.lapses) {
                const changed = takeChanges(this.dayLog!);
                for (const person of changed) logChange(this.log!, person);
                this.lapses.advance(changed);
            }
            advanced.push({ counts: this.effectiveCounts(), infected: infectedCount(this.compiled, this.state.counts) });
        }
        return this.frame(advanced);
    }

    private requireNetwork() {
        if (!this.network) throw new Error("configure() the network before starting a run");
        return this.network;
    }

    /** What decides how fast protection wanes. */
    private waningKeyOf() {
        return JSON.stringify([this.params.immunity, this.params.vaccine]);
    }

    /** People per compartment today, those whose protection has lapsed counting as susceptible. */
    private effectiveCounts() {
        return this.lapses?.effectiveCounts() ?? this.state!.counts.slice();
    }

    /**
     * How far each person in a compartment with waning protection has faded (0–255): none while still protected; most
     * of the way to susceptible once protection has lapsed (a hint of their compartment's colour stays).
     */
    private shade(people: number) {
        return this.lapses?.shade.slice() ?? new Uint8Array(people);
    }

    /**
     * People who can be infected today (see `Frame.susceptible`), from the effective counts: lapsed protection already
     * counts as susceptible (the first compartment); other compartments weigh in by their fixed susceptibility.
     */
    private susceptible(counts: number[]) {
        const fixed = this.model.compartments.map((compartment) => compartment.susceptibility?.(this.params) ?? 0);
        return counts.reduce((total, count, compartment) => total + count * fixed[compartment], 0);
    }

    /** A copy of today's state (safe to transfer to another thread). */
    private frame(days: Frame["days"] = []): Frame {
        const state = this.state!;
        const counts = this.effectiveCounts();
        // Counted here, off the main thread, from the offspring the simulation keeps; on large networks a few times a
        // second (a pass over everyone, for halos that don't need every frame).
        const now = performance.now();
        if (!this.summary || state.states.length <= SUMMARY_EVERY_FRAME_UP_TO || now - this.summaryAt >= SUMMARY_INTERVAL_MS || this.fresh) {
            this.summary = outbreakSummary(state.states, state.offspring, { limit: MAX_SUPERSPREADERS });
            this.summaryAt = now;
        }
        const summary = this.summary;
        const changed = takeChanges(this.log!);
        const basedOn = this.fresh ? -1 : this.frameId;
        this.fresh = false;
        this.frameId++;
        return {
            runKey: this.runKey,
            id: this.frameId,
            basedOn,
            changed,
            day: state.day,
            indexCases: state.indexCases,
            states: state.states.slice(),
            infectedBy: state.infectedBy.slice(),
            counts,
            infected: infectedCount(this.compiled, state.counts),
            everInfected: state.everInfectedCount,
            susceptible: this.susceptible(counts),
            days,
            shade: this.shade(state.states.length),
            // A copy: the frame's arrays are handed to the page (transferred), and the summary is reused between counts.
            superspreaders: summary.superspreaders.slice(),
        };
    }
}
