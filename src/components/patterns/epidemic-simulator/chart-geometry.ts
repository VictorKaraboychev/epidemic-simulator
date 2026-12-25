/** Pure geometry for `EpidemicChart`: scales, line paths and end-label placement. */
import { CHART_CHARACTER_WIDTH, CHART_END_LABEL_OFFSET, CHART_END_VALUE_X, CHART_PAD } from "@/components/patterns/epidemic-simulator/constants";

export interface ChartBox {
    width: number;
    height: number;
    pad: { top: number; right: number; bottom: number; left: number };
}

/** The plot's padding, with room on the right for an end label as long as `longestCount` (e.g. "1,000,000"). */
export const chartPad = (longestCount: string) => ({
    ...CHART_PAD,
    right: Math.max(CHART_PAD.right, Math.ceil(CHART_END_LABEL_OFFSET + CHART_END_VALUE_X + longestCount.length * CHART_CHARACTER_WIDTH)),
});

/** Day → x and count → y for a plot of `maxDay` days and `population` people. */
export const chartScales = ({ width, height, pad }: ChartBox, maxDay: number, population: number) => {
    const plotWidth = width - pad.left - pad.right;
    const plotHeight = height - pad.top - pad.bottom;
    return {
        plotWidth,
        plotHeight,
        x: (day: number) => pad.left + (day / maxDay) * plotWidth,
        y: (value: number) => pad.top + (1 - value / population) * plotHeight,
    };
};

/**
 * The points to draw for one series of `count` days, at most about `maxPoints` of them: a long run is split into
 * buckets of days and each keeps its lowest and highest day (in order), so peaks survive however many days there are.
 */
export const linePoints = (values: ArrayLike<number>, count: number, maxPoints = Infinity): [day: number, value: number][] => {
    if (count <= maxPoints) return Array.from({ length: count }, (_, day) => [day, values[day]]);
    const buckets = Math.max(1, Math.floor(maxPoints / 2));
    const points: [number, number][] = [[0, values[0]]];
    for (let bucket = 0; bucket < buckets; bucket++) {
        const from = Math.max(1, Math.floor((bucket * count) / buckets));
        const to = Math.min(count - 1, Math.floor(((bucket + 1) * count) / buckets));
        let [low, high] = [from, from];
        for (let day = from; day < to; day++) {
            if (values[day] < values[low]) low = day;
            if (values[day] > values[high]) high = day;
        }
        for (const day of low < high ? [low, high] : [high, low]) if (day > points[points.length - 1][0]) points.push([day, values[day]]);
    }
    if (points[points.length - 1][0] !== count - 1) points.push([count - 1, values[count - 1]]);
    return points;
};

/** An SVG path through `values` (one per day), cut at `maxDay` and thinned to about `maxPoints` points. */
export const linePath = (values: ArrayLike<number>, maxDay: number, x: (day: number) => number, y: (value: number) => number, maxPoints = Infinity) =>
    linePoints(values, Math.min(values.length, maxDay + 1), maxPoints)
        .map(([day, value], i) => `${i === 0 ? "M" : "L"}${x(day).toFixed(1)},${y(value).toFixed(1)}`)
        .join("");

/** The outline of a band between `low` and `high` (one value per day), as a closed SVG path. */
export const bandPath = (
    low: ArrayLike<number>,
    high: ArrayLike<number>,
    maxDay: number,
    x: (day: number) => number,
    y: (value: number) => number,
    maxPoints = Infinity,
) => {
    const days = Math.min(low.length, high.length, maxDay + 1);
    const back = linePoints(low, days, maxPoints).reverse();
    return `${linePath(high, maxDay, x, y, maxPoints)}${back.map(([day, value]) => `L${x(day).toFixed(1)},${y(value).toFixed(1)}`).join("")}Z`;
};

/** A round number at or above `value`, for the top of an axis whose half is also labelled: 1, 2, 3, 4, 5, 6 or 8 × a power of ten. */
export const niceTop = (value: number) => {
    if (value <= 2) return 2;
    const power = 10 ** Math.floor(Math.log10(value));
    return ([1, 2, 3, 4, 5, 6, 8, 10].find((step) => step * power >= value) ?? 10) * power;
};

/**
 * Spreads end labels so none are closer than `gap`: top to bottom, each one is pushed below the one above;
 * then bottom to top, each is pulled back above the one below (and the last above `bottom`), so all stay in the plot.
 */
export const placeEndLabels = <T extends { y: number }>(labels: T[], gap: number, bottom: number): T[] => {
    const placed = [...labels]
        .sort((a, b) => a.y - b.y)
        .reduce<T[]>((result, label) => {
            const previous = result[result.length - 1];
            result.push({ ...label, y: previous && label.y - previous.y < gap ? previous.y + gap : label.y });
            return result;
        }, []);
    for (let index = placed.length - 1; index >= 0; index--) {
        const limit = index === placed.length - 1 ? bottom : placed[index + 1].y - gap;
        placed[index] = { ...placed[index], y: Math.min(placed[index].y, limit) };
    }
    return placed;
};

/** The day under an x position in the plot, clamped to the days simulated so far. */
export const dayAt = (viewX: number, padLeft: number, plotWidth: number, maxDay: number, lastDay: number) =>
    Math.min(lastDay, Math.max(0, Math.round(((viewX - padLeft) / plotWidth) * maxDay)));
