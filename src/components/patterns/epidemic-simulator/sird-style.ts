/** How the simulator's compartments look: colours, chart series and network marks, all derived from the model. */
import type { CompartmentModel, ModelParams } from "epidemic-engine/advanced";
import { INFECTED_SCALE, SUSCEPTIBLE_ALPHA } from "@/components/patterns/epidemic-simulator/constants";
import type en from "@/i18n/messages/en.json";

/** A compartment's colour token: `--color-sir-<key>` in `tokens.css` (validated together for colour blindness). */
export const compartmentColor = (key: string) => `var(--color-sir-${key})`;

/** Deaths are crosses and the exposed (infected, not yet infectious) are rings, so states read by shape too. */
export type MarkShape = "dot" | "ring" | "cross";

/** How the network draws people in a compartment. */
export interface CompartmentStyle {
    /** CSS custom property holding the colour. */
    token: string;
    shape: MarkShape;
    alpha: number;
    scale: number;
    /** People here carry the infection: the link that infected them is drawn in their colour (grey once they don't). */
    infected: boolean;
    /** For compartments whose susceptibility changes with time (waning immunity): the colour people fade towards. */
    fadeToken?: string;
}

/** A label under `figure`; each compartment's `name` must have one. */
export type CompartmentLabel = keyof (typeof en)["figure"];

export interface Series {
    /** Index into the model's compartments (and the history's series). */
    index: number;
    key: string;
    /** Message key under `figure`. */
    label: CompartmentLabel;
    color: string;
    shape: MarkShape;
    infectious: boolean;
    /** Immunity wanes in this compartment (its people fade towards susceptible). */
    waning: boolean;
}

type AnyModel = CompartmentModel<ModelParams> | CompartmentModel<never>;

const shapeOf = (compartment: AnyModel["compartments"][number]): MarkShape =>
    compartment.dead ? "cross" : compartment.infected && !compartment.infectious ? "ring" : "dot";

/** Network marks by compartment: infectious people are larger, people still susceptible a touch quieter. */
export const stylesFor = (model: AnyModel): CompartmentStyle[] =>
    model.compartments.map((compartment) => ({
        token: `--color-sir-${compartment.key}`,
        shape: shapeOf(compartment),
        alpha: compartment.susceptibility && !compartment.infected ? SUSCEPTIBLE_ALPHA : 1,
        scale: compartment.infectious ? INFECTED_SCALE : 1,
        infected: Boolean(compartment.infected),
        // Recovered people fade towards the susceptible colour as their immunity wanes.
        fadeToken: compartment.susceptibilityAfter ? `--color-sir-${model.compartments[0].key}` : undefined,
    }));

/** Chart and legend series in the model's order. */
export const seriesFor = (model: AnyModel): Series[] =>
    model.compartments.map((compartment, index) => ({
        index,
        key: compartment.key,
        label: compartment.name as CompartmentLabel,
        color: compartmentColor(compartment.key),
        shape: shapeOf(compartment),
        infectious: Boolean(compartment.infectious),
        waning: Boolean(compartment.susceptibilityAfter),
    }));

/** Paint order: infectious compartments last, so their lines are never hidden under the others. */
export const paintOrder = (series: Series[]) => [...series].sort((a, b) => Number(a.infectious) - Number(b.infectious));
