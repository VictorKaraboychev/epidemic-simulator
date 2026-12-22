import { Caveat, Group, Pathogen, type PathogenId } from "epidemic-engine/advanced";
import { describe, expect, it } from "vitest";
import en from "@/i18n/messages/en.json";
import { PARAMETER_KEYS } from "@/lib/epidemic/simulation-config";

/** The engine declares the ids (diseases, population groups, caveats, parameters); the simulator's copy names each. */
const copy = en.simulator;

describe("simulator copy", () => {
    it("names every disease, with a line for each value it shows", () => {
        for (const disease of Pathogen.all) {
            expect(copy.presets.items[disease.id as PathogenId], disease.id).toBeTruthy();
            const details = copy.presets.details[disease.id as PathogenId];
            expect(details).toMatchObject({ r0: expect.any(String), infectious: expect.any(String), fatality: expect.any(String) });
            expect(details).toMatchObject({ vaccine: expect.any(String), coverage: expect.any(String) });
            if (disease.values.latentDays) expect(details).toHaveProperty("latent");
            if (disease.immunity?.halfLife || disease.immunity?.lifelong) expect(details).toHaveProperty("immunity");
            if (disease.values.dispersion) expect(details).toHaveProperty("superspreading");
        }
    });

    it("labels every population group and explains every caveat", () => {
        for (const id of Object.values(Group)) expect(copy.populations.items[id], id).toBeTruthy();
        for (const id of Object.values(Caveat)) expect(copy.presets.caveats.items[id], id).toBeTruthy();
    });

    it("explains every parameter that has a slider", () => {
        const help = copy.help as Record<string, string>;
        // `latentVariation` has no slider: presets set it.
        for (const key of PARAMETER_KEYS.filter((key) => key !== "latentVariation")) expect(help[key], key).toBeTruthy();
    });
});
