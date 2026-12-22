/**
 * Adjusting a slider with the scroll wheel: whole "notches" from accumulated scrolling (a mouse wheel sends one large
 * delta per notch, a trackpad many small ones), each moving the value by a fiftieth of its range (one step with Shift),
 * snapped to the slider's step. Up and right raise the value.
 */

/** Pixels of scrolling per notch. */
export const WHEEL_NOTCH_PX = 50;
/** A notch moves the value by this fraction of the range (at least one step). */
const NOTCH_SHARE = 1 / 50;
/** Pixels per line and per page, for wheels that report in those units. */
const LINE_PX = 33;
const PAGE_PX = 600;

/** One wheel event's scrolling, in pixels, positive to raise the value (up or right, whichever is larger). */
export const wheelDistance = ({ deltaX, deltaY, deltaMode }: { deltaX: number; deltaY: number; deltaMode: number }) => {
    const unit = deltaMode === 1 ? LINE_PX : deltaMode === 2 ? PAGE_PX : 1;
    return (Math.abs(deltaX) > Math.abs(deltaY) ? deltaX : -deltaY) * unit;
};

/** Whole notches in `distance` (toward zero), and what's left to carry into the next event. */
export const wheelNotches = (distance: number) => {
    const notches = Math.trunc(distance / WHEEL_NOTCH_PX) || 0;
    return { notches, rest: distance - notches * WHEEL_NOTCH_PX };
};

const decimalsOf = (step: number) => (Number.isInteger(step) ? 0 : (step.toString().split(".")[1]?.length ?? 0));

/** `value` moved by `notches`, within [min, max] and on the step grid. */
export const nudge = (value: number, notches: number, { min, max, step, fine = false }: { min: number; max: number; step: number; fine?: boolean }) => {
    const increment = fine ? step : Math.max(step, Math.round(((max - min) * NOTCH_SHARE) / step) * step);
    const raw = Math.min(max, Math.max(min, value + notches * increment));
    const snapped = min + Math.round((raw - min) / step) * step;
    return Number(Math.min(max, Math.max(min, snapped)).toFixed(decimalsOf(step)));
};
