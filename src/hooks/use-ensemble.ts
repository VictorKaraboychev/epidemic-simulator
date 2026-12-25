import { useEffect, useEffectEvent, useState } from "react";
import { ENSEMBLE_RUNS, type EnsembleRequest, type EnsembleRun, type EnsembleSummary, summarizeRuns } from "@/lib/epidemic/ensemble";
import { startEnsemble } from "@/lib/epidemic/ensemble-client";

/** Wait this long after settings change before starting (a slider being dragged settles first). */
const START_DELAY_MS = 400;
/** The summary is redone at most this often as outbreaks finish. */
const SUMMARY_INTERVAL_MS = 200;

interface EnsembleState {
    /** The settings it's for. */
    key: string;
    summary: EnsembleSummary | null;
    failed: boolean;
}

/**
 * Runs `ENSEMBLE_RUNS` outbreaks with the current settings while `enabled`, summed up as they finish, and again
 * whenever the settings change. `request` is null until the network is ready.
 */
export const useEnsemble = (request: EnsembleRequest | null, enabled: boolean) => {
    const [state, setState] = useState<EnsembleState | null>(null);
    const key = request ? JSON.stringify(request) : null;
    const complete = state !== null && state.key === key && (state.failed || state.summary?.runs.length === ENSEMBLE_RUNS);

    const start = useEffectEvent((forKey: string) => {
        const people = request!.config.population;
        const runs: EnsembleRun[] = [];
        let timer = 0;
        const summarize = () => {
            timer = 0;
            setState({ key: forKey, summary: summarizeRuns(runs, people), failed: false });
        };
        const stop = startEnsemble(
            request!,
            (run) => {
                runs.push(run);
                if (!timer) timer = window.setTimeout(summarize, runs.length === ENSEMBLE_RUNS ? 0 : SUMMARY_INTERVAL_MS);
            },
            () => {
                window.clearTimeout(timer);
                setState({ key: forKey, summary: null, failed: true });
            },
        );
        return () => {
            window.clearTimeout(timer);
            stop();
        };
    });

    const needed = enabled && key !== null && !complete;
    useEffect(() => {
        if (!needed) return;
        let stop = () => {};
        const timer = window.setTimeout(() => (stop = start(key)), START_DELAY_MS);
        return () => {
            window.clearTimeout(timer);
            stop();
        };
    }, [needed, key]);

    const current = state?.key === key ? state : null;
    return {
        /** The outbreaks finished so far; the last settings' until the first of the new ones are in. */
        summary: (current ?? state)?.summary ?? null,
        /** True while showing the last settings' outbreaks. */
        stale: current === null && state !== null,
        done: current?.summary?.runs.length ?? 0,
        failed: current?.failed ?? false,
    };
};
