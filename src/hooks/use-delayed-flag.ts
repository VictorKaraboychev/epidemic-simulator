import { useEffect, useState } from "react";

/**
 * `flag`, but only once it has stayed true for `delayMs`; false again as soon as it is. For loading indicators that
 * would only flash on quick loads.
 */
export const useDelayedFlag = (flag: boolean, delayMs: number) => {
    const [shown, setShown] = useState(false);
    useEffect(() => {
        if (!flag) return;
        const timer = setTimeout(() => setShown(true), delayMs);
        return () => {
            clearTimeout(timer);
            setShown(false);
        };
    }, [flag, delayMs]);
    return flag && shown;
};
