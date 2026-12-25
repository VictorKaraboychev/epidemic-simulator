import { describe, expect, it } from "vitest";
import { bandPath, chartPad, chartScales, dayAt, linePath, linePoints, niceTop, placeEndLabels } from "@/components/patterns/epidemic-simulator/chart-geometry";

const BOX = { width: 140, height: 120, pad: { top: 10, right: 20, bottom: 10, left: 20 } };

describe("chartPad", () => {
    it("widens the right side only for counts too long for it", () => {
        expect(chartPad("250")).toEqual(chartPad("5"));
        expect(chartPad("1,000,000").right).toBeGreaterThan(chartPad("250").right);
        // The offset and key, then nine 10px monospace characters (6px each).
        expect(chartPad("1,000,000").right).toBeGreaterThanOrEqual(18 + 9 * 6);
    });
});

describe("chartScales", () => {
    it("maps day 0 and the last day to the plot's edges, and 0 and the whole population to its bottom and top", () => {
        const { x, y, plotWidth, plotHeight } = chartScales(BOX, 50, 250);
        expect([plotWidth, plotHeight]).toEqual([100, 100]);
        expect([x(0), x(50)]).toEqual([20, 120]);
        expect([y(0), y(250)]).toEqual([110, 10]);
    });
});

describe("linePath", () => {
    it("draws one point per day and stops at the axis end", () => {
        const { x, y } = chartScales(BOX, 2, 250);
        expect(linePath([250, 125, 0, 0], 2, x, y)).toBe("M20.0,10.0L70.0,60.0L120.0,110.0");
    });
});

describe("linePoints", () => {
    it("keeps every day of a short run", () => {
        expect(linePoints([1, 2, 3], 3)).toEqual([
            [0, 1],
            [1, 2],
            [2, 3],
        ]);
    });

    it("thins a long run to about the point budget, keeping its ends and its peak", () => {
        const values = Array.from({ length: 5000 }, (_, day) => (day === 3210 ? 999 : Math.sin(day / 100)));
        const points = linePoints(values, values.length, 400);
        expect(points.length).toBeLessThanOrEqual(402);
        expect(points[0][0]).toBe(0);
        expect(points[points.length - 1][0]).toBe(4999);
        expect(points.some(([day, value]) => day === 3210 && value === 999)).toBe(true);
        expect(points.every(([day], i) => i === 0 || day > points[i - 1][0])).toBe(true);
    });
});

describe("placeEndLabels", () => {
    it("keeps labels that are already far enough apart where they are, sorted top to bottom", () => {
        expect(placeEndLabels([{ y: 80 }, { y: 20 }], 13, 100).map((label) => label.y)).toEqual([20, 80]);
    });

    it("pushes crowded labels apart by the gap", () => {
        expect(placeEndLabels([{ y: 50 }, { y: 52 }, { y: 54 }], 13, 200).map((label) => label.y)).toEqual([50, 63, 76]);
    });

    it("pulls labels back up so the lowest stays above the bottom", () => {
        expect(placeEndLabels([{ y: 98 }, { y: 99 }, { y: 100 }], 13, 100).map((label) => label.y)).toEqual([74, 87, 100]);
    });

    it("does not change the labels it was given", () => {
        const labels = [{ y: 5 }, { y: 6 }];
        placeEndLabels(labels, 13, 100);
        expect(labels).toEqual([{ y: 5 }, { y: 6 }]);
    });
});

describe("dayAt", () => {
    it("rounds to the nearest day and clamps to the days simulated so far", () => {
        expect(dayAt(70, 20, 100, 50, 50)).toBe(25);
        expect(dayAt(0, 20, 100, 50, 50)).toBe(0);
        expect(dayAt(120, 20, 100, 50, 10)).toBe(10);
    });
});

describe("bandPath", () => {
    it("runs along the top of the band and back along the bottom", () => {
        const { x, y } = chartScales(BOX, 2, 250);
        expect(bandPath([0, 125, 0], [250, 250, 250], 2, x, y)).toBe("M20.0,10.0L70.0,10.0L120.0,10.0L120.0,110.0L70.0,60.0L20.0,110.0Z");
    });
});

describe("niceTop", () => {
    it("rounds up to a number whose half reads well too", () => {
        expect([0, 1.4, 3, 47, 402, 5001, 80_000, 910_000].map(niceTop)).toEqual([2, 2, 3, 50, 500, 6000, 80_000, 1_000_000]);
    });
});
