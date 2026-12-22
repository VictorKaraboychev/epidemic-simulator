import { describe, expect, it } from "vitest";
import { withPeriod } from "@/utils/format/citation";
import { DECIMAL_FORMAT, PERCENT_FORMAT, REPRODUCTION_FORMAT } from "@/utils/format/number";

describe("citations", () => {
    it("adds a period only when one is missing", () => {
        expect(withPeriod("Zhang Z")).toBe("Zhang Z.");
        expect(withPeriod("He X, et al.")).toBe("He X, et al.");
    });
});

describe("number formats", () => {
    const percent = new Intl.NumberFormat("en", PERCENT_FORMAT);
    const decimal = new Intl.NumberFormat("en", DECIMAL_FORMAT);

    it("shows every rate to two significant figures, never rounding small ones to 0%", () => {
        expect(percent.format(0.000054)).toBe("0.0054%");
        expect(percent.format(0.0047)).toBe("0.47%");
        expect(percent.format(0.046)).toBe("4.6%");
        expect(percent.format(0.15)).toBe("15%");
        expect(percent.format(0)).toBe("0%");
        expect(decimal.format(2.79)).toBe("2.8");
        expect(decimal.format(13.2)).toBe("13");
    });
});

describe("reproduction numbers", () => {
    it("keep two significant figures within four characters", () => {
        const format = (value: number) => new Intl.NumberFormat("en", REPRODUCTION_FORMAT).format(value);
        expect([0.0098, 0.013, 0.47, 2.79, 9.5, 15].map(format)).toEqual(["0.01", "0.01", "0.47", "2.8", "9.5", "15"]);
    });
});
