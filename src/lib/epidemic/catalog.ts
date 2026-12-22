/**
 * The website's choices on top of the engine (`epidemic-engine`), which leaves them to the app: which pathogens the
 * simulator offers and how its reference list numbers their sources, seeds short enough to type, the population group
 * it opens on, how many superspreaders it haloes, and how big each person's dot is. Also its network configuration,
 * in the units the simulator works in (a canvas layout and a population).
 */
import {
    CONTACTS_CITATION,
    type CitationId,
    Group,
    type Network,
    Pathogen,
    PathogenId,
    type PathogenProfile,
    SUPERSPREADING_CITATION,
    buildPopulationNetwork,
    citationsOf,
    fatalityGroups,
    seededRandom,
} from "epidemic-engine/advanced";

/** Pathogens kept out of the simulator: influenza B behaves almost exactly like influenza A in this model. */
export const HIDDEN_PATHOGENS: readonly PathogenId[] = [PathogenId.InfluenzaB];

/** The pathogens the simulator offers, in the engine's order. */
export const VISIBLE_PATHOGENS: readonly Pathogen[] = Pathogen.all.filter((pathogen) => !HIDDEN_PATHOGENS.includes(pathogen.id as PathogenId));

/**
 * Citations in order of first use, so reference numbers read 1, 2, 3… down the pathogen list, then the sources behind
 * superspreading and contacts. Only offered pathogens contribute, so the list never cites a hidden one.
 */
export const CITATION_ORDER: CitationId[] = [...new Set([...VISIBLE_PATHOGENS.flatMap(citationsOf), SUPERSPREADING_CITATION, CONTACTS_CITATION])];

export const citationNumber = (id: CitationId) => CITATION_ORDER.indexOf(id) + 1;

/** At most this many population groups per pathogen besides its base group, so the chips fit the space reserved. */
export const MAX_POPULATION_GROUPS = 4;

/** The figure opens on the elderly, where age-dependent fatality is easiest to see. */
export const DEFAULT_POPULATION_ID: Group = Group.Elderly;

/**
 * The population in effect: the chosen group if this pathogen has fatality data for it, else the base group
 * (`Group.All`). The choice is kept, so switching back to a pathogen with that group restores it.
 */
export const effectivePopulation = (pathogen: PathogenProfile | null, population: Group): Group =>
    fatalityGroups(pathogen).some((group) => group.id === population) ? population : Group.All;

/** At most this many superspreaders are haloed (the biggest), so a million-person outbreak doesn't halo thousands. */
export const MAX_SUPERSPREADERS = 400;

export const MIN_SEED = 10000;
export const MAX_SEED = 99999;

/** A five-digit seed: short enough to read off the screen and type back in. */
export const randomSeed = () => MIN_SEED + Math.floor(Math.random() * (MAX_SEED - MIN_SEED + 1));

/** A network as the simulator configures it: the canvas layout it is laid out on, and the population. */
export interface NetworkConfig {
    seed: number;
    /** World size: people are placed in a `width` × `height` area (the view scales it to the screen). */
    layout: { width: number; height: number };
    population: number;
    contacts: number;
    /** Superspreading's gatherings: contact numbers vary far more. */
    contactVariation: boolean;
}

/** Equal keys build equal networks. */
export const networkKey = ({ seed, layout, population, contacts, contactVariation }: NetworkConfig) =>
    `${seed}:${layout.width}x${layout.height}:${population}:${contacts}:${contactVariation ? 1 : 0}`;

/** The seeded network for a configuration (the engine's US 2024 population network). */
export const buildSimulationNetwork = ({ seed, layout, population, contacts, contactVariation }: NetworkConfig): Network =>
    buildPopulationNetwork({ seed, world: layout, people: population, contacts, superspreading: contactVariation });

/** Dot radius range at roomy spacing (world units); dots shrink on crowded canvases. */
export const NODE_RADIUS = { min: 2.6, max: 4 };
/** Spacing on roomy canvases, the share of the canvas spacing may cover, and the limits on shrinking dots. */
const MAX_NODE_SPACING = 30;
const PACKING = 0.38;
const MIN_RADIUS_SCALE = 0.6;
/** A dot's diameter never exceeds this share of the spacing, so dots don't overlap. */
const MAX_DOT_SHARE = 0.8;
/** Mixed into the seed for the dots' sizes, independent of the network's draw. */
const RADIUS_SALT = 0x3c6ef372;

/** Each person's dot radius, in world units: a little varied, smaller when people are packed closer. */
export const dotRadii = (config: Pick<NetworkConfig, "seed" | "layout" | "population">, count: number) => {
    const { width, height } = config.layout;
    const spacing = Math.min(MAX_NODE_SPACING, Math.sqrt((PACKING * 4 * width * height) / (Math.PI * config.population)));
    const scale = Math.min(Math.max(MIN_RADIUS_SCALE, spacing / MAX_NODE_SPACING), (MAX_DOT_SHARE * spacing) / (2 * NODE_RADIUS.max));
    const random = seededRandom(config.seed ^ RADIUS_SALT);
    return Float32Array.from({ length: count }, () => (NODE_RADIUS.min + random() * (NODE_RADIUS.max - NODE_RADIUS.min)) * scale);
};
