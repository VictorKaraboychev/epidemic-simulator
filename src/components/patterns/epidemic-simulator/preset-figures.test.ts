import { Pathogen, type PathogenId, baseGroupOf } from "epidemic-engine/advanced";
import { createFormatter, createTranslator } from "use-intl";
import { describe, expect, it } from "vitest";
import { presetFigures } from "@/components/patterns/epidemic-simulator/preset-figures";
import en from "@/i18n/messages/en.json";

const format = createFormatter({ locale: "en" });
const BOUNDS = en.simulator.populations.bound;
const figuresOf = (id: Parameters<typeof Pathogen.get>[0]) =>
    presetFigures(Pathogen.get(id), format.number, (rate, bound) => BOUNDS[bound].replace("{rate}", rate));

/** Each catalog line that states a value, and the figure(s) it must take that value from. */
const LINE_FIGURES: Record<string, RegExp> = {
    r0: /\{r0(Range)?\}/,
    fatality: /\{ifr(Range)?\}/,
    latent: /\{latent(Range)?\}/,
    immunity: /\{halfLife\}/,
    superspreading: /\{k\}/,
    vaccine: /\{efficacy\}/,
    coverage: /\{coverage\}/,
};

describe("preset figures", () => {
    it("format each value from the data, to the precision of its kind", () => {
        expect(figuresOf("covid-ancestral")).toMatchObject({
            r0: "2.79",
            ifr: "0.47%",
            latent: "5.5 days",
            latentRange: "5.1–5.9 days",
            halfLife: "2.4 years",
            vaccineHalfLife: "6 months",
            efficacy: "88%",
            coverage: "69%",
        });
        expect(figuresOf("influenza-a")).toMatchObject({ r0Range: "1.19–1.37", halfLifeRange: "3.5–7 years" });
        expect(figuresOf("ebola")).toMatchObject({ recovery: "16.4 days", death: "7.5 days", ifrRange: "25–90%", generationInterval: "15.3 days" });
        expect(figuresOf("rsv").halfLife).toBe("3.2 months");
        // Coverage only one group has (children's second measles dose).
        expect(figuresOf("measles").coverage).toBe("77%");
    });

    it("show a bound with its sign", () => {
        expect(figuresOf("pertussis").halfLife).toBe("> 21 years");
        expect(figuresOf("influenza-b").latent).toBe("< 0.6 days");
    });

    it("fill every placeholder in every disease's lines, so no line restates a number the data holds", () => {
        for (const disease of Pathogen.all) {
            const errors: unknown[] = [];
            // Untyped: the keys are built from data.
            const t = createTranslator({ locale: "en", messages: en, onError: (error) => errors.push(error) }) as unknown as (
                key: string,
                values: Record<string, string>,
            ) => string;
            const figures = presetFigures(disease, format.number, (rate) => rate);
            const lines = en.simulator.presets.details[disease.id as PathogenId] as Record<string, string>;
            const noVaccine = disease.vaccination && "none" in disease.vaccination;
            const noFatality = !baseGroupOf(disease).ifr;
            const lifelongImmunity = Boolean(disease.immunity?.lifelong);
            for (const [line, message] of Object.entries(lines)) {
                const text = t(`simulator.presets.details.${disease.id}.${line}`, figures);
                expect(text, `${disease.id}.${line}`).not.toMatch(/[{}]/);
                const figure = LINE_FIGURES[line];
                const exempt =
                    (noVaccine && (line === "vaccine" || line === "coverage")) ||
                    (noFatality && line === "fatality") ||
                    (lifelongImmunity && line === "immunity");
                if (figure && !exempt) expect(message, `${disease.id}.${line}`).toMatch(figure);
            }
            expect(errors, disease.id).toEqual([]);
        }
    });
});
