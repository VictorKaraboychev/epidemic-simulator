import { useEffect, useEffectEvent } from "react";

/** Elements where Space already means something: typing, pressing a focused control, opening a menu. */
const OWNS_SPACE =
    "input, textarea, select, button, a[href], summary, [contenteditable=''], [contenteditable='true'], [role='button'], [role='switch'], [role='radio'], [role='checkbox'], [role='slider'], [role='menuitem'], [role='option'], [role='tab']";

/**
 * Calls `onPress` when Space is pressed anywhere on the page, unless focus is on something Space already works
 * (a button, a field, a switch…) or a modifier is held. Page-wide shortcuts suit full-screen tools only: elsewhere
 * Space scrolls the page.
 */
export const useSpaceKey = (onPress: () => void, enabled = true) => {
    const press = useEffectEvent(onPress);
    useEffect(() => {
        if (!enabled) return;
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== " " || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented) return;
            if (event.target instanceof Element && event.target.closest(OWNS_SPACE)) return;
            event.preventDefault();
            press();
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [enabled]);
};
