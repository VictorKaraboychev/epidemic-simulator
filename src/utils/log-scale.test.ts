import { describe, expect, it } from "vitest";
import { logScale } from "@/utils/log-scale";

describe("log scale", () => {
    const scale = logScale(0.00001, 0.9);

    it("puts 0 at the left end and the maximum at the right", () => {
        expect(scale.toPosition(0)).toBe(0);
        expect(scale.fromPosition(0)).toBe(0);
        expect(scale.toPosition(0.9)).toBeCloseTo(1, 12);
        expect(scale.fromPosition(1)).toBe(0.9);
    });

    it("gives equal ratios equal room, and round-trips values to two significant figures", () => {
        const step = (from: number, to: number) => scale.toPosition(to) - scale.toPosition(from);
        expect(step(0.0001, 0.001)).toBeCloseTo(step(0.01, 0.1), 12);
        for (const value of [0.000054, 0.0047, 0.046, 0.5]) expect(scale.fromPosition(scale.toPosition(value))).toBe(value);
    });
});
