import { useCallback, useSyncExternalStore } from "react";

/** Whether a CSS media query matches, kept current. */
export const useMediaQuery = (query: string) => {
    // Stable per query: a new function would subscribe again on every render.
    const subscribe = useCallback(
        (callback: () => void) => {
            const media = window.matchMedia(query);
            media.addEventListener("change", callback);
            return () => media.removeEventListener("change", callback);
        },
        [query],
    );
    return useSyncExternalStore(
        subscribe,
        () => window.matchMedia(query).matches,
        () => false,
    );
};
