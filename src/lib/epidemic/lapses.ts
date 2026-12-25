/**
 * Whose protection (after recovery or vaccination) has lapsed, kept up to date a day at a time. Checking everyone every
 * day costs a pass over a million people even when a handful are infected; instead, each person's day is worked out
 * once, when they gain protection, and each day handles only the people it's the day for.
 */
import type { CompiledModel, EpidemicState, Rates } from "epidemic-engine/advanced";

type Tables = Rates["susceptibilityByDay"];

/** The first day of a stay on which protection has lapsed for this `threshold` (susceptibility only rises), or -1 for never. */
const lapseDay = (table: Float64Array, threshold: number) => {
    let [low, high] = [0, table.length - 1];
    if (table[high] < threshold) return -1;
    while (low < high) {
        const middle = (low + high) >> 1;
        if (table[middle] >= threshold) high = middle;
        else low = middle + 1;
    }
    return low;
};

export class LapseTracker {
    /** Per person: `lapsedShade` once their protection has lapsed, else 0. */
    readonly shade: Uint8Array;
    /** The lapsed by compartment, and which one each was counted in. */
    private readonly counts: number[];
    private readonly countedIn: Uint8Array;
    /** Who may lapse on each day still to come. */
    private due = new Map<number, number[]>();

    constructor(
        private readonly compiled: CompiledModel,
        private readonly state: EpidemicState,
        private tables: Tables,
        private readonly lapsedShade: number,
        /** Told whenever someone lapses, or no longer has. */
        private readonly onChange: (person: number) => void,
    ) {
        this.shade = new Uint8Array(state.states.length);
        this.countedIn = new Uint8Array(state.states.length);
        this.counts = compiled.keys.map(() => 0);
        this.recheckEveryone();
    }

    /** How fast protection wanes changed: work out everyone's day again. */
    setTables(tables: Tables) {
        this.tables = tables;
        this.recheckEveryone();
    }

    /** A day has passed, in which these people changed compartment. */
    advance(changed: ArrayLike<number>) {
        for (let k = 0; k < changed.length; k++) this.recheck(changed[k]);
        const today = this.due.get(this.state.day);
        if (!today) return;
        this.due.delete(this.state.day);
        // Someone who has moved on since is due on another day, or never.
        for (const person of today) if (this.shade[person] === 0 && this.daysLeft(person) === 0) this.set(person, true);
    }

    /** People per compartment, with the lapsed counted as susceptible (the engine's `effectiveCounts`). */
    effectiveCounts() {
        const counts = this.state.counts.map((count, compartment) => count - this.counts[compartment]);
        counts[0] += this.counts.reduce((sum, count) => sum + count, 0);
        return counts;
    }

    private recheckEveryone() {
        this.due = new Map();
        for (let person = 0; person < this.shade.length; person++) this.recheck(person);
    }

    private recheck(person: number) {
        const left = this.daysLeft(person);
        if (left > 0) {
            const day = this.state.day + left;
            const due = this.due.get(day);
            if (due) due.push(person);
            else this.due.set(day, [person]);
        }
        this.set(person, left === 0);
    }

    /** Days until this person's protection lapses: 0 if it has, -1 if it never will (or they have none to lose). */
    private daysLeft(person: number) {
        const { states, entered, threshold, day } = this.state;
        const compartment = states[person];
        const table = this.compiled.waning[compartment] ? this.tables[compartment] : null;
        if (!table) return -1;
        const lapse = lapseDay(table, threshold[person]);
        return lapse < 0 ? -1 : Math.max(0, entered[person] + lapse - day);
    }

    private set(person: number, lapsed: boolean) {
        const was = this.shade[person] !== 0;
        if (was) this.counts[this.countedIn[person]]--;
        if (lapsed) {
            this.countedIn[person] = this.state.states[person];
            this.counts[this.countedIn[person]]++;
        }
        if (was === lapsed) return;
        this.shade[person] = lapsed ? this.lapsedShade : 0;
        this.onChange(person);
    }
}
