/** Share of the track given to exactly 0, before the log scale starts. */
const ZERO_SHARE = 0.03;

/**
 * Converts between values and track positions (0…1) for a log scale from `min` to `max`: 0 at the very left, then
 * equal ratios take equal distances. Values come back rounded to two significant figures.
 */
export const logScale = (min: number, max: number) => {
    const span = Math.log(max / min);
    return {
        toPosition: (value: number) => (value <= 0 ? 0 : ZERO_SHARE + (1 - ZERO_SHARE) * Math.min(1, Math.max(0, Math.log(value / min) / span))),
        fromPosition: (position: number) => {
            if (position < ZERO_SHARE / 2) return 0;
            const fraction = Math.max(0, (position - ZERO_SHARE) / (1 - ZERO_SHARE));
            return Math.min(max, Number((min * Math.exp(fraction * span)).toPrecision(2)));
        },
    };
};
