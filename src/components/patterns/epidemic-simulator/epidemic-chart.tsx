import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import { type History, type Theory, countsOn, seriesOf } from "epidemic-engine/advanced";
import { useFormatter, useTranslations } from "use-intl";
import { chartPad, chartScales, dayAt, linePath, placeEndLabels } from "@/components/patterns/epidemic-simulator/chart-geometry";
import {
    CHART_AXIS_LABEL_GAP,
    CHART_DAY_LABEL_INSET,
    CHART_END_KEY_LENGTH,
    CHART_END_LABEL_GAP,
    CHART_END_LABEL_OFFSET,
    CHART_END_VALUE_X,
    CHART_GRID_SHARES,
    CHART_INITIAL_WIDTH,
    CHART_LINE_WIDTH,
    CHART_MARKER_RADIUS,
    CHART_MIN_WIDTH,
    CHART_THEORY,
    CHART_TOOLTIP_FLIP,
} from "@/components/patterns/epidemic-simulator/constants";
import { type Series, paintOrder } from "@/components/patterns/epidemic-simulator/sird-style";
import { cx } from "@/utils/cx";
import { AXIS_COUNT_FORMAT, PERCENT_FORMAT } from "@/utils/format/number";

interface EpidemicChartProps {
    history: History;
    /** The model's compartments, in history order. */
    series: Series[];
    /** Model name for labels, e.g. "SIRD". */
    modelName: string;
    /** Deterministic reference curves, drawn dashed behind the simulation. */
    theory?: Theory;
    population: number;
    /** The x-axis spans at least this many days (the simulation extends it if it runs longer). */
    minDays: number;
    /** Rendered height in pixels. */
    height: number;
    className?: string;
}

/**
 * People per compartment by day: 2px simulation lines over light dashed theory lines, a recessive grid,
 * direct end labels, and a crosshair tooltip on pointer and arrow keys. Long runs are thinned to about two points
 * per pixel, so drawing stays cheap however many days there are.
 */
export const EpidemicChart = ({ history, series, modelName, theory, population, minDays, height, className }: EpidemicChartProps) => {
    const painted = paintOrder(series);
    const t = useTranslations();
    const format = useFormatter();
    const svgRef = useRef<SVGSVGElement>(null);
    const [hoverDay, setHoverDay] = useState<number | null>(null);

    // Draw in real pixels (viewBox = rendered width) so labels keep their size on narrow screens.
    const [width, setWidth] = useState(CHART_INITIAL_WIDTH);
    useEffect(() => {
        const element = svgRef.current?.parentElement;
        if (!element) return;
        const observer = new ResizeObserver(([entry]) => setWidth(Math.max(CHART_MIN_WIDTH, Math.round(entry.contentRect.width))));
        observer.observe(element);
        return () => observer.disconnect();
    }, []);
    const lastDay = history.length - 1;
    const maxDay = Math.max(minDays, lastDay);
    // Room for the largest count any label can show, so the plot never resizes during a run.
    const pad = chartPad(format.number(population));
    const { x, y, plotWidth, plotHeight } = chartScales({ width, height, pad }, maxDay, population);
    const bottom = pad.top + plotHeight;
    const path = (values: ArrayLike<number>) => linePath(values, maxDay, x, y, 2 * plotWidth);

    // Direct labels at the line ends, nudged apart so they never overlap and kept inside the plot.
    const latest = countsOn(history, lastDay);
    const endLabels = placeEndLabels(
        series.map((item) => ({ key: item.key, color: item.color, value: latest[item.index], y: y(latest[item.index]) })),
        CHART_END_LABEL_GAP,
        bottom,
    );

    const dayFromPointer = (event: PointerEvent<SVGSVGElement>) => {
        const rect = svgRef.current?.getBoundingClientRect();
        if (!rect) return null;
        return dayAt(((event.clientX - rect.left) / rect.width) * width, pad.left, plotWidth, maxDay, lastDay);
    };

    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        const step = { ArrowLeft: -1, ArrowRight: 1, Home: -Infinity, End: Infinity }[event.key];
        if (step === undefined) return;
        event.preventDefault();
        setHoverDay((current) => Math.min(lastDay, Math.max(0, (current ?? lastDay) + step)));
    };

    const activeDay = hoverDay !== null ? Math.min(hoverDay, lastDay) : null;
    const active = activeDay !== null ? countsOn(history, activeDay) : null;
    const activeTheory = activeDay !== null && theory && activeDay <= theory.days ? theory.series.map((series) => series[activeDay]) : undefined;
    const tooltipLeft = activeDay !== null ? (x(activeDay) / width) * 100 : 0;
    const readout = active
        ? `${t("simulator.day", { day: activeDay! })}: ${series
              .map(
                  (item) =>
                      `${t(`figure.${item.label}`)} ${format.number(active[item.index])} (${format.number(active[item.index] / population, PERCENT_FORMAT)})`,
              )
              .join(", ")}`
        : "";

    return (
        <div
            tabIndex={0}
            role="group"
            aria-label={t("simulator.chart.label", { model: modelName })}
            onKeyDown={onKeyDown}
            onBlur={() => setHoverDay(null)}
            className={cx("relative rounded-lg outline-focus-ring focus-visible:outline-2 focus-visible:outline-offset-4", className)}
        >
            <svg
                ref={svgRef}
                viewBox={`0 0 ${width} ${height}`}
                style={{ height }}
                className="block w-full touch-pan-y overflow-visible"
                onPointerMove={(event) => setHoverDay(dayFromPointer(event))}
                onPointerLeave={() => setHoverDay(null)}
                aria-hidden="true"
            >
                {/* Recessive grid: 0, half, and the whole population. */}
                {CHART_GRID_SHARES.map((share) => (
                    <g key={share}>
                        <line
                            x1={pad.left}
                            x2={pad.left + plotWidth}
                            y1={y(population * share)}
                            y2={y(population * share)}
                            className="stroke-border-secondary"
                            strokeWidth={1}
                        />
                        <text
                            x={pad.left - CHART_AXIS_LABEL_GAP}
                            y={y(population * share)}
                            dy="0.32em"
                            textAnchor="end"
                            className="fill-text-quaternary font-mono text-[10px]"
                        >
                            {format.number(Math.round(population * share), AXIS_COUNT_FORMAT)}
                        </text>
                    </g>
                ))}
                <text x={pad.left} y={height - CHART_DAY_LABEL_INSET} className="fill-text-quaternary font-mono text-[10px]">
                    {t("simulator.day", { day: 0 })}
                </text>
                <text x={pad.left + plotWidth} y={height - CHART_DAY_LABEL_INSET} textAnchor="end" className="fill-text-quaternary font-mono text-[10px]">
                    {t("simulator.day", { day: maxDay })}
                </text>

                {/* Theory: light dashed lines behind the simulation. */}
                {theory &&
                    painted.map((item) => (
                        <path
                            key={`theory-${item.key}`}
                            d={path(theory.series[item.index])}
                            fill="none"
                            stroke={item.color}
                            strokeOpacity={CHART_THEORY.opacity}
                            strokeWidth={CHART_THEORY.width}
                            strokeDasharray={CHART_THEORY.dash}
                            strokeLinecap="round"
                        />
                    ))}

                {painted.map((item) => (
                    <path
                        key={item.key}
                        d={path(seriesOf(history, item.index))}
                        fill="none"
                        stroke={item.color}
                        strokeWidth={CHART_LINE_WIDTH}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                    />
                ))}

                {/* End labels: values in ink, identity from the short line key beside them. */}
                {endLabels.map((label) => (
                    <g key={label.key} transform={`translate(${x(lastDay) + CHART_END_LABEL_OFFSET}, ${label.y})`}>
                        <line x1={0} x2={CHART_END_KEY_LENGTH} y1={0} y2={0} stroke={label.color} strokeWidth={CHART_LINE_WIDTH} strokeLinecap="round" />
                        <text x={CHART_END_VALUE_X} dy="0.32em" className="fill-text-secondary font-mono text-[10px] tabular-nums">
                            {format.number(label.value)}
                        </text>
                    </g>
                ))}

                {active && activeDay !== null && (
                    <g>
                        <line x1={x(activeDay)} x2={x(activeDay)} y1={pad.top} y2={bottom} className="stroke-border-primary" strokeWidth={1} />
                        {painted.map((item) => (
                            <circle
                                key={item.key}
                                cx={x(activeDay)}
                                cy={y(active[item.index])}
                                r={CHART_MARKER_RADIUS}
                                fill={item.color}
                                className="stroke-surface"
                                strokeWidth={2}
                            />
                        ))}
                    </g>
                )}
            </svg>

            {active && activeDay !== null && (
                <div
                    className={cx(
                        "pointer-events-none absolute top-0 z-10 rounded-lg bg-primary-solid px-3 py-2 text-xs text-white shadow-lg ring-1 ring-white/10",
                        tooltipLeft > CHART_TOOLTIP_FLIP ? "-translate-x-[calc(100%+12px)]" : "translate-x-3",
                    )}
                    style={{ left: `${tooltipLeft}%` }}
                >
                    {/* A small table: labels left, numbers right-aligned in a monospace face, so every column lines up. */}
                    <table className="border-separate border-spacing-x-0 border-spacing-y-0.5 text-left">
                        <thead>
                            <tr className="font-mono text-[11px] text-white/60">
                                <th colSpan={2} className="pr-4 font-normal">
                                    {t("simulator.day", { day: activeDay })}
                                </th>
                                <th className="pr-1 text-right font-normal">{t("simulator.theory.legend")}</th>
                                {activeTheory && <th className="pl-3 text-right font-normal">{t("simulator.theory.tooltip")}</th>}
                            </tr>
                        </thead>
                        <tbody>
                            {series.map((item) => (
                                <tr key={item.key}>
                                    <td className="pr-2">
                                        <span className="block h-0.5 w-3 rounded-full" style={{ backgroundColor: item.color }} />
                                    </td>
                                    <td className="pr-4 text-white/70">{t(`figure.${item.label}`)}</td>
                                    <td className="pr-1 text-right font-mono whitespace-nowrap tabular-nums">
                                        <span className="font-semibold text-white">{format.number(active[item.index])}</span>{" "}
                                        <span className="text-[11px] text-white/60">({format.number(active[item.index] / population, PERCENT_FORMAT)})</span>
                                    </td>
                                    {activeTheory && (
                                        <td className="pl-3 text-right font-mono text-white/60 tabular-nums">
                                            {format.number(Math.round(activeTheory[item.index]))}
                                        </td>
                                    )}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
            <p aria-live="polite" className="sr-only">
                {readout}
            </p>
        </div>
    );
};
