import { type RefObject, useEffect, useRef } from "react";
import { nudge, wheelDistance, wheelNotches } from "@/utils/wheel-adjust";

/**
 * A scroll that started elsewhere (the page, a side panel) carries on over a slider for this long after its last
 * event, so scrolling a panel full of sliders never changes one by passing over it.
 */
const SCROLL_LATCH_MS = 400;
/**
 * When the last wheel event no slider took happened (one listener for the page, shared by every slider): the event's own
 * time, so a busy page handling it late doesn't change the gap between two.
 */
let lastPageScroll = -Infinity;
const taken = new WeakSet<Event>();
let listening = false;
const listen = () => {
    if (listening || typeof window === "undefined") return;
    listening = true;
    window.addEventListener("wheel", (event) => !taken.has(event) && (lastPageScroll = event.timeStamp), { passive: true });
};

interface WheelAdjustOptions {
    value: number;
    min: number;
    max: number;
    step: number;
    disabled?: boolean;
    onChange?: (value: number) => void;
}

/** Lets the scroll wheel (or a trackpad) move a slider while the pointer is over `ref`: see `wheel-adjust.ts`. */
export const useWheelAdjust = (ref: RefObject<HTMLElement | null>, options: WheelAdjustOptions) => {
    // The latest options, read by one listener attached once (re-attaching on every value would drop the carry).
    const latest = useRef(options);
    useEffect(() => {
        latest.current = options;
    });
    useEffect(() => {
        const element = ref.current;
        if (!element) return;
        listen();
        let carry = 0;
        const onWheel = (event: WheelEvent) => {
            const { value, min, max, step, disabled, onChange } = latest.current;
            if (disabled || !onChange || event.ctrlKey || event.timeStamp - lastPageScroll < SCROLL_LATCH_MS) return;
            event.preventDefault();
            taken.add(event);
            const { notches, rest } = wheelNotches(carry + wheelDistance(event));
            carry = rest;
            if (!notches) return;
            const next = nudge(value, notches, { min, max, step, fine: event.shiftKey });
            if (next !== value) onChange(next);
        };
        element.addEventListener("wheel", onWheel, { passive: false });
        return () => element.removeEventListener("wheel", onWheel);
    }, [ref]);
};
