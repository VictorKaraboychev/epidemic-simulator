import { type Cited, Pathogen, parameterValues } from "epidemic-engine/advanced";
import { describe, expect, it } from "vitest";
import { PARAMETERS } from "./simulation-config";

const valuesOf = (disease: (typeof Pathogen.all)[number]) => Object.entries(parameterValues(disease)) as [string, Cited][];

/** The sliders have room for every preset: a preset's values are never clamped to a slider's range. */
describe("presets in the sliders", () => {
    it("keep every value that sets a parameter within that parameter's range", () => {
        for (const disease of Pathogen.all) {
            expect(disease.values.r0.value).toBeGreaterThan(0);
            for (const [key, value] of valuesOf(disease)) {
                const parameter = PARAMETERS[key as keyof typeof PARAMETERS];
                if (!parameter) continue;
                expect(value.value, `${disease.id}.${key}`).toBeGreaterThanOrEqual(parameter.min);
                expect(value.value, `${disease.id}.${key}`).toBeLessThanOrEqual(parameter.max);
            }
            expect(disease.contacts >= PARAMETERS.contacts.min && disease.contacts <= PARAMETERS.contacts.max).toBe(true);
        }
    });
});
