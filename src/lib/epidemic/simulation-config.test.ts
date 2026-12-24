import { Pathogen, PathogenId, fatalityRate } from "epidemic-engine/advanced";
import { describe, expect, it } from "vitest";
import {
    DEFAULT_PARAMS,
    DEFAULT_PRESET_ID,
    PARAMETERS,
    PARAMETER_KEYS,
    layoutForAspect,
    maxStepDays,
    measureRate,
    resolveSetup,
    takeDays,
    tickTiming,
} from "./simulation-config";

describe("parameters", () => {
    it("define a default within range for every parameter, with distinct URL keys", () => {
        for (const key of PARAMETER_KEYS) {
            const { min, max, default: value } = PARAMETERS[key];
            expect(value >= min && value <= max).toBe(true);
            expect(DEFAULT_PARAMS[key]).toBe(value);
        }
        const urlKeys = PARAMETER_KEYS.map((key) => PARAMETERS[key].urlKey);
        expect(new Set(urlKeys).size).toBe(urlKeys.length);
    });
});

describe("resolveSetup", () => {
    it("opens on the default preset, with its parameters, auto run on unless starting paused", () => {
        const setup = resolveSetup({}, false);
        const preset = Pathogen.get(DEFAULT_PRESET_ID);
        expect(setup.presetId).toBe(DEFAULT_PRESET_ID);
        expect(setup.params).toMatchObject({
            recoveryDays: preset.values.infectiousDays.value,
            ifr: fatalityRate(preset, setup.populationId),
            contacts: preset.contacts,
        });
        expect(setup).toMatchObject({ autoRun: true, run: 0, indexCases: null });
        expect(resolveSetup({}, true).autoRun).toBe(false);
    });

    it("lets a preset's own parameters win over loose ones, but keeps the initial infected", () => {
        const setup = resolveSetup({ presetId: PathogenId.Measles, params: { ...DEFAULT_PARAMS, contacts: 2, initialCases: 4 } }, false);
        expect(setup.params.contacts).toBe(Pathogen.get("measles").contacts);
        expect(setup.params.initialCases).toBe(4);
    });

    it("keeps every parameter for Custom, and counts hand-picked infected", () => {
        const params = {
            beta: 0.5,
            recoveryDays: 3,
            deathDays: 2.5,
            ifr: 0.05,
            contacts: 6,
            initialCases: 3,
            latentDays: 3,
            latentVariation: 0.4,
            infectiousnessHalfLife: 3,
            immunityHalfLife: 200,
            immunityDelay: 30,
            vaccineCoverage: 0.4,
            vaccineEfficacy: 0.7,
            vaccineHalfLife: 200,
            vaccineDeathProtection: 0.5,
            vaccineSpreadProtection: 0.2,
            immunityDeathProtection: 0.6,
            immunitySpreadProtection: 0.1,
            dispersion: 0.3,
        };
        expect(resolveSetup({ presetId: null, params, seed: 12345, run: 4 }, false)).toMatchObject({ presetId: null, params, seed: 12345, run: 4 });
        expect(resolveSetup({ presetId: null, params, indexCases: [9, 30] }, false).params.initialCases).toBe(2);
    });
});

describe("network layouts", () => {
    it("pick the closest shape, so small resizes keep the same network", () => {
        expect(layoutForAspect(1152, 176).id).toBe("wide");
        expect(layoutForAspect(1000, 176).id).toBe("wide");
        expect(layoutForAspect(700, 176).id).toBe("banner");
        expect(layoutForAspect(700, 320).id).toBe("landscape");
        expect(layoutForAspect(375, 320).id).toBe("portrait");
    });
});

describe("tick timing", () => {
    it("owes days at each speed's pace and steps whole days, carrying the rest", () => {
        expect(tickTiming(4).dayMs).toBe(250);
        const ten = tickTiming(40);
        // Frames every 16.7 ms at 40 days a second (a day per 25 ms): over a second, 40 days in whole-day steps.
        let owed = 0;
        let days = 0;
        for (let frame = 0; frame < 60; frame++) {
            owed += 1000 / 60 / ten.dayMs;
            const step = takeDays(owed, ten);
            owed = step.owed;
            days += step.days;
        }
        expect(days).toBeGreaterThanOrEqual(39);
        expect(days).toBeLessThanOrEqual(40);
    });

    it("steps several days per frame when frames can't keep up, within bounds", () => {
        const timing = tickTiming(120);
        // A large network drawing ≈ 5 frames a second: 24 days a frame, still 120 days a second.
        expect(takeDays(200 / timing.dayMs, timing).days).toBe(24);
        // A long stall steps at most 300 ms' worth at a time and carries no more than that: the rest is dropped.
        expect(takeDays(10_000 / timing.dayMs, timing)).toEqual({ days: timing.maxDays, owed: timing.maxDays });
        expect(timing.maxDays).toBe(36);
    });

    it("takes fewer days at once when they're slow, so a large network keeps moving", () => {
        const timing = tickTiming(120);
        expect(maxStepDays(timing, null)).toBe(timing.maxDays);
        // Quick days: the catch-up limit still holds.
        expect(maxStepDays(timing, { days: 10, ms: 5 })).toBe(timing.maxDays);
        // 20 ms a day: 5 days take the 100 ms a step may.
        expect(maxStepDays(timing, { days: 36, ms: 720 })).toBe(5);
        // Always at least a day, however slow.
        expect(maxStepDays(timing, { days: 1, ms: 5000 })).toBe(1);
    });
});

describe("measured pace", () => {
    it("is the days covered over the last second, once there's enough to measure", () => {
        const samples: Parameters<typeof measureRate>[0] = [];
        expect(measureRate(samples, { time: 0, day: 0 })).toBeNull();
        expect(measureRate(samples, { time: 100, day: 2 })).toBeNull();
        // 20 days a second, then a slowdown to 5: the window forgets the fast start.
        for (let time = 200; time <= 1000; time += 100) measureRate(samples, { time, day: time / 50 });
        expect(measureRate(samples, { time: 1100, day: 22 })).toBeCloseTo(20);
        let rate = 0;
        for (let time = 1200, day = 22; time <= 3000; time += 100) rate = measureRate(samples, { time, day: (day += 0.5) })!;
        expect(rate).toBeCloseTo(5);
    });
});
