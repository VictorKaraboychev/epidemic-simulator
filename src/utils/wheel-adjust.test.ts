import { describe, expect, it } from "vitest";
import { nudge, wheelDistance, wheelNotches } from "@/utils/wheel-adjust";

describe("wheel adjust", () => {
    it("reads up and right as raising, in pixels whatever the wheel's units", () => {
        expect(wheelDistance({ deltaX: 0, deltaY: -100, deltaMode: 0 })).toBe(100);
        expect(wheelDistance({ deltaX: 30, deltaY: 4, deltaMode: 0 })).toBe(30);
        expect(wheelDistance({ deltaX: 0, deltaY: 3, deltaMode: 1 })).toBe(-99);
    });

    it("turns scrolling into whole notches, carrying the rest (a trackpad's small deltas add up)", () => {
        expect(wheelNotches(120)).toEqual({ notches: 2, rest: 20 });
        expect(wheelNotches(-30)).toEqual({ notches: 0, rest: -30 });
    });

    it("moves a fiftieth of the range per notch (one step with Shift), on the step grid and within range", () => {
        expect(nudge(5, 1, { min: 1, max: 30, step: 0.1 })).toBe(5.6);
        expect(nudge(5, 1, { min: 1, max: 30, step: 0.1, fine: true })).toBe(5.1);
        expect(nudge(3, -2, { min: 1, max: 50, step: 1 })).toBe(1);
        expect(nudge(0.29, 1, { min: 0, max: 1, step: 0.001 })).toBe(0.31);
        expect(nudge(29.9, 3, { min: 1, max: 30, step: 0.1 })).toBe(30);
    });
});
