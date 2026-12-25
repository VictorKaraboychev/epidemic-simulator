import { type KeyboardEvent, type PointerEvent, useRef, useState } from "react";
import { useFormatter, useTranslations } from "use-intl";
import { chartScales, linePath, niceTop } from "@/components/patterns/epidemic-simulator/chart-geometry";
import {
    CHART_AXIS_LABEL_GAP,
    CHART_CHARACTER_WIDTH,
    CHART_DAY_LABEL_INSET,
    CHART_ENSEMBLE,
    CHART_GRID_SHARES,
    CHART_INITIAL_WIDTH,
    CHART_LINE_WIDTH,
    CHART_MARKER_RADIUS,
    CHART_MIN_WIDTH,
    CHART_TAIL_SHARE,
    CHART_TOOLTIP_FLIP,
} from "@/components/patterns/epidemic-simulator/constants";
import { compartmentColor } from "@/components/patterns/epidemic-simulator/sird-style";
import { useElementSize } from "@/hooks/use-element-size";
import { type EnsembleRun, peakDayOf, tookOff } from "@/lib/epidemic/ensemble";
import { cx } from "@/utils/cx";
import { AXIS_COUNT_FORMAT } from "@/utils/format/number";

const COLOR = compartmentColor("i");

/** The last day `infected` is still over `floor` (0 if never). */
const lastDayOver = (infected: ArrayLike<number>, floor: number) => {
    let day = infected.length - 1;
    while (day > 0 && infected[day] <= floor) day--;
    return day;
};

/** The outbreaks' lines. Its own component, so a run playing on top doesn't redraw them. */
const Lines = ({ paths }: { paths: string[] }) => (
    <g fill="none" stroke={COLOR} strokeWidth={CHART_ENSEMBLE.width} strokeOpacity={CHART_ENSEMBLE.opacity} strokeLinejoin="round">
        {paths.map((path, k) => (
            <path key={k} d={path} />
        ))}
    </g>
);

/**
 * People infected by day in each of many outbreaks, a thin line each, with the run on screen over them in ink. The
 * outbreak nearest the pointer (or chosen with the arrow keys) is picked out and summed up; clicking plays it.
 */
export const EnsembleChart = ({
    runs,
    people,
    current,
    height,
    onWatch,
    className,
}: {
    runs: EnsembleRun[];
    people: number;
    /** People infected each day in the run on screen. */
    current: ArrayLike<number>;
    height: number;
    onWatch: (run: EnsembleRun) => void;
    className?: string;
}) => {
    const t = useTranslations("simulator");
    const format = useFormatter();
    const hostRef = useRef<HTMLDivElement>(null);
    const svgRef = useRef<SVGSVGElement>(null);
    const [picked, setPicked] = useState<number | null>(null);
    const size = useElementSize(hostRef, { width: CHART_INITIAL_WIDTH, height });
    // Drawn in real pixels, so labels keep their size on narrow screens.
    const width = Math.max(CHART_MIN_WIDTH, size.width);

    const peakDays = runs.map(peakDayOf);
    const most = Math.max(...runs.map((run, k) => run.infected[peakDays[k]]));
    const floor = most * CHART_TAIL_SHARE;
    const lastDay = Math.max(1, ...runs.map((run) => lastDayOver(run.infected, floor)));
    const top = niceTop(most);
    const { pad } = CHART_ENSEMBLE;
    const { x, y, plotWidth } = chartScales({ width, height, pad }, lastDay, top);
    const pathOf = (values: ArrayLike<number>) => linePath(values, lastDay, x, y, plotWidth);
    const paths = runs.map((run) => pathOf(run.infected));

    // The outbreak whose line passes nearest the pointer on the day under it.
    const nearest = (event: PointerEvent<SVGSVGElement>) => {
        const rect = svgRef.current!.getBoundingClientRect();
        const scale = width / rect.width;
        const day = Math.min(lastDay, Math.max(0, Math.round((((event.clientX - rect.left) * scale - pad.left) / plotWidth) * lastDay)));
        const at = (event.clientY - rect.top) * scale;
        const distance = (run: EnsembleRun) => Math.abs(y(run.infected[day] ?? 0) - at);
        return runs.reduce((best, run, k) => (distance(run) < distance(runs[best]) ? k : best), 0);
    };
    // The arrow keys go through them from the earliest peak to the latest.
    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key === "Enter" && picked !== null && runs[picked]) return onWatch(runs[picked]);
        const step = { ArrowLeft: -1, ArrowRight: 1, Home: -Infinity, End: Infinity }[event.key];
        if (step === undefined) return;
        event.preventDefault();
        const order = runs.map((_, k) => k).sort((a, b) => peakDays[a] - peakDays[b] || a - b);
        const from = picked === null ? (step > 0 ? -1 : order.length) : order.indexOf(picked);
        setPicked(order[Math.min(order.length - 1, Math.max(0, from + step))]);
    };

    const run = picked === null ? null : (runs[picked] ?? null);
    const peakDay = run && picked !== null ? peakDays[picked] : 0;
    const summary = !run
        ? []
        : tookOff(run, people)
          ? [t("runs.peakOn", { count: run.infected[peakDay], day: peakDay }), t("runs.died", { count: run.deaths })]
          : [t("runs.fizzled", { days: run.infected.length - 1 }), t("runs.infected", { count: run.everInfected })];
    const tooltipLeft = (x(Math.min(lastDay, peakDay)) / width) * 100;

    // The run on screen is named at its latest day, on whichever side has room.
    const now = Math.min(lastDay, current.length - 1);
    const label = t("runs.current");
    const labelLeft = x(Math.max(0, now)) + 8 + label.length * CHART_CHARACTER_WIDTH > pad.left + plotWidth;

    return (
        <div
            ref={hostRef}
            tabIndex={0}
            role="group"
            aria-label={t("runs.chartLabel", { runs: runs.length })}
            onKeyDown={onKeyDown}
            onBlur={() => setPicked(null)}
            className={cx("relative rounded-lg outline-focus-ring focus-visible:outline-2 focus-visible:outline-offset-4", className)}
        >
            <svg
                ref={svgRef}
                viewBox={`0 0 ${width} ${height}`}
                style={{ height }}
                className="block w-full cursor-pointer touch-pan-y overflow-visible"
                onPointerMove={(event) => setPicked(nearest(event))}
                onPointerLeave={() => setPicked(null)}
                onClick={(event) => onWatch(runs[nearest(event as unknown as PointerEvent<SVGSVGElement>)])}
                aria-hidden="true"
            >
                {CHART_GRID_SHARES.map((share) => (
                    <g key={share}>
                        <line
                            x1={pad.left}
                            x2={pad.left + plotWidth}
                            y1={y(top * share)}
                            y2={y(top * share)}
                            className="stroke-border-secondary"
                            strokeWidth={1}
                        />
                        <text
                            x={pad.left - CHART_AXIS_LABEL_GAP}
                            y={y(top * share)}
                            dy="0.32em"
                            textAnchor="end"
                            className="fill-text-quaternary font-mono text-[10px]"
                        >
                            {format.number(top * share, AXIS_COUNT_FORMAT)}
                        </text>
                    </g>
                ))}
                <text x={pad.left} y={height - CHART_DAY_LABEL_INSET} className="fill-text-quaternary font-mono text-[10px]">
                    {t("day", { day: 0 })}
                </text>
                <text x={pad.left + plotWidth} y={height - CHART_DAY_LABEL_INSET} textAnchor="end" className="fill-text-quaternary font-mono text-[10px]">
                    {t("day", { day: lastDay })}
                </text>

                <Lines paths={paths} />
                {run && <path d={paths[picked!]} fill="none" stroke={COLOR} strokeWidth={CHART_LINE_WIDTH} strokeLinejoin="round" />}
                {current.length > 1 && (
                    <g>
                        <path d={pathOf(current)} fill="none" className="stroke-fg-primary" strokeWidth={CHART_ENSEMBLE.currentWidth} strokeLinejoin="round" />
                        <text
                            x={x(now) + (labelLeft ? -8 : 8)}
                            y={y(Math.min(top, current[now])) - 8}
                            textAnchor={labelLeft ? "end" : "start"}
                            className="fill-text-primary stroke-surface [stroke-width:3px] font-mono text-[10px] [paint-order:stroke]"
                        >
                            {label}
                        </text>
                    </g>
                )}
                {run && (
                    <circle
                        cx={x(Math.min(lastDay, peakDay))}
                        cy={y(run.infected[peakDay])}
                        r={CHART_MARKER_RADIUS}
                        fill={COLOR}
                        className="stroke-surface"
                        strokeWidth={2}
                    />
                )}
            </svg>

            {run && (
                <div
                    className={cx(
                        "pointer-events-none absolute top-0 z-10 rounded-lg bg-primary-solid px-3 py-2 text-xs whitespace-nowrap text-white shadow-lg ring-1 ring-white/10",
                        tooltipLeft > CHART_TOOLTIP_FLIP ? "-translate-x-[calc(100%+12px)]" : "translate-x-3",
                    )}
                    style={{ left: `${tooltipLeft}%` }}
                >
                    <p className="font-semibold">{summary[0]}</p>
                    <p className="mt-0.5 text-white/70">{summary[1]}</p>
                </div>
            )}
            <p aria-live="polite" className="sr-only">
                {summary.join(", ")}
            </p>
        </div>
    );
};
