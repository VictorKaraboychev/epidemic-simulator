import { type KeyboardEvent, type PointerEvent, useRef, useState } from "react";
import { useFormatter, useTranslations } from "use-intl";
import { bandPath, chartScales, dayAt, linePath, niceTop } from "@/components/patterns/epidemic-simulator/chart-geometry";
import {
    CHART_AXIS_LABEL_GAP,
    CHART_DAY_LABEL_INSET,
    CHART_ENSEMBLE,
    CHART_GRID_SHARES,
    CHART_INITIAL_WIDTH,
    CHART_LINE_WIDTH,
    CHART_MARKER_RADIUS,
    CHART_MIN_WIDTH,
    CHART_TOOLTIP_FLIP,
} from "@/components/patterns/epidemic-simulator/constants";
import { compartmentColor } from "@/components/patterns/epidemic-simulator/sird-style";
import { useElementSize } from "@/hooks/use-element-size";
import type { Bands } from "@/lib/epidemic/ensemble";
import { cx } from "@/utils/cx";
import { AXIS_COUNT_FORMAT } from "@/utils/format/number";

const COLOR = compartmentColor("i");

/**
 * People infected by day over many outbreaks: the median line over the ranges the middle 50% and 95% fall in, with the
 * run on screen as a thin line in ink. A crosshair reads a day, on pointer and arrow keys.
 */
export const EnsembleChart = ({
    bands,
    runs,
    stopped,
    current,
    minDays,
    height,
    className,
}: {
    bands: Bands;
    /** How many outbreaks the bands cover. */
    runs: number;
    /** Some were still going on the bands' last day, when they were stopped: nothing is known of them after it. */
    stopped: boolean;
    /** People infected each day in the run on screen. */
    current: ArrayLike<number>;
    /** The x-axis spans at least this many days (longer if an outbreak does). */
    minDays: number;
    height: number;
    className?: string;
}) => {
    const t = useTranslations("simulator");
    const format = useFormatter();
    const hostRef = useRef<HTMLDivElement>(null);
    const svgRef = useRef<SVGSVGElement>(null);
    const [hoverDay, setHoverDay] = useState<number | null>(null);
    const size = useElementSize(hostRef, { width: CHART_INITIAL_WIDTH, height });
    // Drawn in real pixels, so labels keep their size on narrow screens.
    const width = Math.max(CHART_MIN_WIDTH, size.width);

    const lastDay = bands.median.length - 1;
    const maxDay = Math.max(minDays, lastDay, current.length - 1);
    let most = 0;
    for (let day = 0; day <= lastDay; day++) most = Math.max(most, bands.high95[day]);
    for (let day = 0; day < current.length; day++) most = Math.max(most, current[day]);
    const top = niceTop(most);
    const pad = CHART_ENSEMBLE.pad;
    const { x, y, plotWidth, plotHeight } = chartScales({ width, height, pad }, maxDay, top);
    const bottom = pad.top + plotHeight;
    const points = 2 * plotWidth;

    const readDay = (event: PointerEvent<SVGSVGElement>) => {
        const rect = svgRef.current!.getBoundingClientRect();
        setHoverDay(dayAt(((event.clientX - rect.left) / rect.width) * width, pad.left, plotWidth, maxDay, maxDay));
    };
    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        const step = { ArrowLeft: -1, ArrowRight: 1, Home: -Infinity, End: Infinity }[event.key];
        if (step === undefined) return;
        event.preventDefault();
        setHoverDay((day) => Math.min(maxDay, Math.max(0, (day ?? 0) + step)));
    };

    const day = hoverDay === null ? null : Math.min(hoverDay, maxDay);
    // Past the bands' last day every outbreak is over, unless some were stopped there.
    const known = day !== null && (day <= lastDay || !stopped);
    const on = (values: ArrayLike<number>) => format.number(Math.round(values[day!] ?? 0));
    const range = (low: ArrayLike<number>, high: ArrayLike<number>) => t("runs.range", { low: on(low), high: on(high) });
    const rows =
        day === null
            ? []
            : [
                  ...(known
                      ? [
                            { key: "median", label: t("runs.median"), value: on(bands.median) },
                            { key: "middle50", label: t("runs.middle50"), value: range(bands.low50, bands.high50) },
                            { key: "middle95", label: t("runs.middle95"), value: range(bands.low95, bands.high95) },
                        ]
                      : []),
                  ...(day < current.length ? [{ key: "current", label: t("runs.one"), value: on(current) }] : []),
              ];
    const tooltipLeft = day === null ? 0 : (x(day) / width) * 100;

    return (
        <div
            ref={hostRef}
            tabIndex={0}
            role="group"
            aria-label={t("runs.chartLabel", { runs })}
            onKeyDown={onKeyDown}
            onBlur={() => setHoverDay(null)}
            className={cx("relative rounded-lg outline-focus-ring focus-visible:outline-2 focus-visible:outline-offset-4", className)}
        >
            <svg
                ref={svgRef}
                viewBox={`0 0 ${width} ${height}`}
                style={{ height }}
                className="block w-full touch-pan-y overflow-visible"
                onPointerMove={readDay}
                onPointerLeave={() => setHoverDay(null)}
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
                    {t("day", { day: maxDay })}
                </text>

                <path d={bandPath(bands.low95, bands.high95, maxDay, x, y, points)} fill={COLOR} fillOpacity={CHART_ENSEMBLE.opacity95} />
                <path d={bandPath(bands.low50, bands.high50, maxDay, x, y, points)} fill={COLOR} fillOpacity={CHART_ENSEMBLE.opacity50} />
                <path d={linePath(bands.median, maxDay, x, y, points)} fill="none" stroke={COLOR} strokeWidth={CHART_LINE_WIDTH} strokeLinejoin="round" />
                <path
                    d={linePath(current, maxDay, x, y, points)}
                    fill="none"
                    className="stroke-fg-primary"
                    strokeWidth={CHART_ENSEMBLE.currentWidth}
                    strokeLinejoin="round"
                />

                {day !== null && (
                    <g>
                        <line x1={x(day)} x2={x(day)} y1={pad.top} y2={bottom} className="stroke-border-primary" strokeWidth={1} />
                        {known && (
                            <circle
                                cx={x(day)}
                                cy={y(bands.median[day] ?? 0)}
                                r={CHART_MARKER_RADIUS}
                                fill={COLOR}
                                className="stroke-surface"
                                strokeWidth={2}
                            />
                        )}
                    </g>
                )}
            </svg>

            {day !== null && (
                <div
                    className={cx(
                        "pointer-events-none absolute top-0 z-10 rounded-lg bg-primary-solid px-3 py-2 text-xs text-white shadow-lg",
                        tooltipLeft > CHART_TOOLTIP_FLIP ? "-translate-x-[calc(100%+12px)]" : "translate-x-3",
                    )}
                    style={{ left: `${tooltipLeft}%` }}
                >
                    <p className="font-mono text-[11px] text-white/60">{t("day", { day })}</p>
                    <dl className="mt-0.5 grid grid-cols-[auto_auto] gap-x-4 gap-y-0.5 whitespace-nowrap">
                        {rows.map((row) => (
                            <div key={row.key} className="contents">
                                <dt className="text-white/70">{row.label}</dt>
                                <dd className="text-right font-mono tabular-nums">{row.value}</dd>
                            </div>
                        ))}
                    </dl>
                </div>
            )}
            <p aria-live="polite" className="sr-only">
                {day !== null && `${t("day", { day })}: ${rows.map((row) => `${row.label} ${row.value}`).join(", ")}`}
            </p>
        </div>
    );
};
