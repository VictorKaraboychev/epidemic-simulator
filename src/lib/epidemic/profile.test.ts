import { Group, Pathogen } from "epidemic-engine/advanced";
import { describe, expect, it } from "vitest";
import { PARAMETERS, diseaseParams } from "./simulation-config";

describe("infectiousness profile in the sliders", () => {
    it("comes from the presets: fitted where published intervals call for it, flat otherwise", () => {
        expect(diseaseParams(Pathogen.get("covid-ancestral"), Group.All)).toMatchObject({ recoveryDays: 8, infectiousnessHalfLife: 1.3 });
        expect(diseaseParams(Pathogen.get("measles"), Group.All).infectiousnessHalfLife).toBe(PARAMETERS.infectiousnessHalfLife.max);
    });
});
