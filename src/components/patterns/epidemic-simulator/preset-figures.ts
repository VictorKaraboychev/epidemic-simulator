import { type Cited, type PathogenProfile, baseGroupOf } from "epidemic-engine/advanced";
import type { NumberFormatOptions } from "use-intl";
import { SIGNIFICANT_DIGITS, durationUnit } from "@/utils/format/number";

/** Formats a number: use-intl's `format.number`. */
type FormatNumber = (value: number, options: NumberFormatOptions) => string;
/** Writes a bound with its sign: "< 0.6 days", "> 21 years". */
type FormatBound = (text: string, bound: NonNullable<Cited["bound"]>) => string;

/**
 * How a kind of value reads: divided by `per` (days in a year, say), shown to `precision`, then with `unit`. A range
 * shows the unit once ("5.1–5.9 days", "25–90%").
 */
interface Style {
    per: number;
    precision: NumberFormatOptions;
    unit?: NumberFormatOptions;
}

/** R₀ and k, to the precision sources publish them: 2.79 · 9.5 · 0.33. */
const PLAIN: Style = { per: 1, precision: { maximumFractionDigits: 2 } };
/** Rates and shares, to the simulator's two significant figures: 0.47% · 88%. */
const PERCENT: Style = { per: 0.01, precision: { maximumSignificantDigits: SIGNIFICANT_DIGITS }, unit: { style: "unit", unit: "percent" } };
/** Periods in days: 5.5 days · 16.4 days. */
const DAYS: Style = { per: 1, precision: { maximumFractionDigits: 1 }, unit: { style: "unit", unit: "day", unitDisplay: "long" } };
/** Half-lives, in the unit that reads best for the value: 46 days · 3.2 months · 2.4 years. */
const duration = (days: number): Style => {
    const { unit, days: per } = durationUnit(days);
    return { per, precision: { maximumSignificantDigits: SIGNIFICANT_DIGITS }, unit: { style: "unit", unit, unitDisplay: "long" } };
};

/**
 * The numbers a disease's catalog lines show, formatted from its data, so the copy holds only the words around them
 * ("R₀ median {r0} (mean 3.28)"). Each value is `{name}`, with its interval as `{nameRange}` when the source gives one;
 * a bound is shown with its sign. Every catalog line gets every figure, and uses the ones it needs.
 */
export const presetFigures = (disease: PathogenProfile, number: FormatNumber, bound: FormatBound): Record<string, string> => {
    const figures: Record<string, string> = {};
    const add = (name: string, value: Cited | undefined, style: Style | ((value: number) => Style)) => {
        if (!value) return;
        const { per, precision, unit } = typeof style === "function" ? style(value.value) : style;
        const text = number(value.value / per, { ...precision, ...unit });
        figures[name] = value.bound ? bound(text, value.bound) : text;
        if (value.interval) {
            figures[`${name}Range`] = `${number(value.interval.low / per, precision)}–${number(value.interval.high / per, { ...precision, ...unit })}`;
        }
    };

    const { values, populations, immunity, vaccination } = disease;
    add("r0", values.r0, PLAIN);
    add("recovery", values.infectiousDays, DAYS);
    add("death", values.fatalInfectiousDays, DAYS);
    add("generationInterval", values.generationInterval, DAYS);
    add("ifr", baseGroupOf(disease).ifr, PERCENT);
    add("latent", values.latentDays, DAYS);
    add("k", values.dispersion, PLAIN);
    add("halfLife", immunity?.halfLife, duration);
    add("delay", immunity?.delay, duration);
    if (vaccination && !("none" in vaccination)) {
        add("efficacy", vaccination.efficacy, PERCENT);
        add("vaccineHalfLife", vaccination.halfLife, duration);
    }
    // Coverage the lines describe: everyone's, else the first group that has it.
    add("coverage", populations.groups.find((group) => group.vaccineCoverage)?.vaccineCoverage, PERCENT);
    return figures;
};
