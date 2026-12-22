import { useMemo } from "react";
import { compileModel, infectionTimeline } from "epidemic-engine/advanced";
import { useFormatter, useTranslations } from "use-intl";
import { type CompartmentLabel, compartmentColor } from "@/components/patterns/epidemic-simulator/sird-style";
import type { SimulationSettings } from "@/hooks/use-epidemic-simulation";
import { modelOf, modelParams } from "@/lib/epidemic/simulation-config";
import { cx } from "@/utils/cx";
import { DAYS_FORMAT } from "@/utils/format/number";

const WIDTH = 300;
/** Days fewer than this share of infections are infectious show no average infectiousness (too few to say). */
const TIMELINE_MIN_SHARE = 0.01;
/** Two lanes on one day axis: where people are (stages), then how infectious they are. */
const STAGES_HEIGHT = 46;
const LANE_GAP = 6;
const CURVE_HEIGHT = 34;
/** Full infectiousness (as on the day someone becomes infectious) reaches this share of the lower lane, under the mean's label. */
const STRENGTH_SCALE = 0.6;
/** Room for the day labels under the lanes. */
const AXIS = 14;
const HEIGHT = STAGES_HEIGHT + LANE_GAP + CURVE_HEIGHT + AXIS;
/** The x-axis ends once all but this share of infections are over (recovered or died). */
const RESOLVED = 0.995;
/** A stage can be labelled on days it holds enough of the lane's height for a line of text. */
const LABEL_SHARE = 0.3;
/** The stages' fill opacity; the infectious stage's runs between these by how infectious its people are that day. */
const BAND_OPACITY = 0.3;
const SHADE_MIN = 0.12;
const SHADE_MAX = 0.6;

type Anchor = "start" | "middle" | "end";
/** A 10px monospace character's width, near enough to keep labels apart. */
const CHARACTER_WIDTH = 6.2;
const LABEL_HEIGHT = 11;

/**
 * One label per stage, at the first of its candidate spots (widest first) whose box doesn't overlap a label already
 * placed: stages that overlap in time (Ebola's latent and infectious) each still get named.
 */
const placeLabels = (candidates: { text: string; spots: { x: number; y: number; anchor: Anchor }[] }[]) => {
    const kept: { text: string; x: number; y: number; anchor: Anchor; left: number; right: number }[] = [];
    for (const { text, spots } of candidates) {
        const width = text.length * CHARACTER_WIDTH;
        for (const spot of spots) {
            const left = spot.anchor === "start" ? spot.x : spot.anchor === "end" ? spot.x - width : spot.x - width / 2;
            const box = { text, ...spot, left, right: left + width };
            const overlaps = kept.some((other) => box.left < other.right + 4 && other.left < box.right + 4 && Math.abs(box.y - other.y) < LABEL_HEIGHT);
            if (!overlaps) {
                kept.push(box);
                break;
            }
        }
    }
    return kept;
};

/**
 * An infection's course from the moment of exposure, for the current settings: on each day, the share of infected
 * people who are latent, infectious, recovered or dead (stacked, so each day's column adds to one), and how infectious
 * those who are infectious are on average (the line, full height as they become infectious: level when infectiousness
 * doesn't fade; the dashed mark, the mean generation interval). Moving
 * any period, the share who die or how fast infectiousness fades reshapes it at once. `inTooltip`: sized and coloured
 * for the dark tooltip (text in the tooltip's own colour).
 */
export const InfectionTimeline = ({
    simulation,
    inTooltip = false,
    className,
}: {
    simulation: SimulationSettings;
    inTooltip?: boolean;
    className?: string;
}) => {
    const t = useTranslations("simulator.controls");
    const tFigure = useTranslations("figure");
    const format = useFormatter();
    const { setup, params } = simulation;
    const model = modelOf(setup);
    const compiled = compileModel(model);
    const { mean, occupancy, strength } = useMemo(
        () => infectionTimeline(modelOf(setup), modelParams(params, params.beta), { minInfectiousShare: TIMELINE_MIN_SHARE }),
        [setup, params],
    );

    // The stages an infection passes through (not the susceptible or vaccinated), in the model's order.
    const stages = model.compartments.flatMap((compartment, index) => (occupancy[index].some((share) => share > 0) ? [{ compartment, index }] : []));
    const outcomes = stages.filter(({ compartment }) => !compartment.infected);
    let shown = occupancy[0].length;
    for (let day = 1; day < shown; day++) {
        if (outcomes.reduce((sum, { index }) => sum + occupancy[index][day], 0) >= RESOLVED) {
            shown = day + 1;
            break;
        }
    }
    const x = (day: number) => (day / shown) * WIDTH;
    // Stages fill the top lane (each day's column adds to one); infectiousness, to its peak, the bottom one.
    const y = (share: number) => STAGES_HEIGHT * (1 - share);
    const curveTop = STAGES_HEIGHT + LANE_GAP;
    const curveBottom = curveTop + CURVE_HEIGHT;
    const yCurve = (value: number) => curveBottom - CURVE_HEIGHT * value;
    // Stacked bands, a step per day: each stage from the top of the ones before it.
    const tops = stages.map((_, k) =>
        Float64Array.from({ length: shown }, (_, day) => stages.slice(0, k + 1).reduce((sum, stage) => sum + occupancy[stage.index][day], 0)),
    );
    const bands = stages.map(({ compartment, index }, k) => {
        const above = tops[k];
        const below = k > 0 ? tops[k - 1] : new Float64Array(shown);
        const top = Array.from(above, (value, day) => `${x(day)},${y(value)} ${x(day + 1)},${y(value)}`);
        const bottom = Array.from(below, (value, day) => `${x(day + 1)},${y(value)} ${x(day)},${y(value)}`).reverse();
        // Where it could be named: the days it's wide enough to hold a word, widest first.
        const spots = Array.from({ length: shown }, (_, day) => day)
            .filter((day) => occupancy[index][day] >= LABEL_SHARE)
            .sort((a, b) => occupancy[index][b] - occupancy[index][a])
            .map((day) => ({ day, middle: (below[day] + above[day]) / 2 }));
        // The infectious stage is shaded day by day by how infectious its people are then, so the half-life shows here too.
        const shading = compiled.infectious[index] ? Array.from({ length: shown }, (_, day) => (Number.isFinite(strength[day]) ? strength[day] : 0)) : null;
        const strongest = shading ? Math.max(...shading, 1e-12) : 1;
        return {
            key: compartment.key,
            name: compartment.name as CompartmentLabel,
            points: [...top, ...bottom].join(" "),
            spots,
            days: shading?.map((value, day) => ({ day, below: below[day], above: above[day], strength: value / strongest })) ?? null,
        };
    });
    // Each stage named where it's widest, unless that would overlap a name already placed (stages that overlap in time).
    const labels = placeLabels(
        bands.map(({ name, spots }) => ({
            text: tFigure(name),
            spots: spots.map(({ day, middle }) => {
                const at = x(day + 0.5);
                const anchor: Anchor = at < 40 ? "start" : at > WIDTH - 60 ? "end" : "middle";
                return { x: Math.min(WIDTH - 4, Math.max(4, at)), y: y(middle), anchor };
            }),
        })),
    );
    // How infectious the infectious are, a step per day, over each run of days enough of them are (usually one).
    const runs: string[][] = [];
    let run: string[] | null = null;
    for (let day = 0; day < shown; day++) {
        if (!Number.isFinite(strength[day])) {
            run = null;
            continue;
        }
        if (!run) runs.push((run = []));
        const height = yCurve(STRENGTH_SCALE * strength[day]);
        run.push(`${x(day)},${height}`, `${x(day + 1)},${height}`);
    }
    const meanText = t("profileMean", { mean: format.number(mean, DAYS_FORMAT) });
    // The mean's label reads to the right of its mark, else to its left, else as near as it fits inside the chart.
    const meanWidth = meanText.length * CHARACTER_WIDTH;
    const meanX = x(mean) + 4 + meanWidth <= WIDTH ? x(mean) + 4 : x(mean) - 4 - meanWidth >= 0 ? x(mean) - 4 - meanWidth : WIDTH - meanWidth;

    return (
        <figure className={cx(inTooltip ? "mt-2 w-62" : "w-full", className)}>
            <svg
                viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
                className="block h-auto w-full overflow-visible"
                role="img"
                aria-label={t("profileChartLabel", { mean: format.number(mean, DAYS_FORMAT) })}
            >
                {bands.map((band) =>
                    band.days ? (
                        // Darker on the days its people are most infectious.
                        <g key={band.key} fill={compartmentColor(band.key)}>
                            {band.days.map(({ day, below, above, strength }) => (
                                <rect
                                    key={day}
                                    x={x(day)}
                                    y={y(above)}
                                    width={x(day + 1) - x(day)}
                                    height={Math.max(0, y(below) - y(above))}
                                    fillOpacity={SHADE_MIN + (SHADE_MAX - SHADE_MIN) * strength}
                                    shapeRendering="crispEdges"
                                />
                            ))}
                        </g>
                    ) : (
                        <polygon key={band.key} points={band.points} fill={compartmentColor(band.key)} fillOpacity={BAND_OPACITY} />
                    ),
                )}
                {labels.map((label) => (
                    <text
                        key={label.text}
                        x={label.x}
                        y={label.y}
                        dy="0.32em"
                        textAnchor={label.anchor}
                        className={cx("font-mono text-[10px]", inTooltip ? "fill-current" : "fill-text-secondary")}
                    >
                        {label.text}
                    </text>
                ))}
                {/* How infectious the infectious are, by day since exposure, and the mean generation interval. */}
                {runs.map((points) => {
                    const [left, right] = [points[0].split(",")[0], points[points.length - 1].split(",")[0]];
                    return (
                        <g key={left}>
                            <polygon
                                points={`${left},${curveBottom} ${points.join(" ")} ${right},${curveBottom}`}
                                fill={compartmentColor("i")}
                                fillOpacity={0.18}
                            />
                            <polyline points={points.join(" ")} fill="none" stroke={compartmentColor("i")} strokeWidth={1.5} strokeLinejoin="round" />
                        </g>
                    );
                })}
                <line x1={0} x2={WIDTH} y1={curveBottom} y2={curveBottom} stroke="currentColor" strokeOpacity={0.3} strokeWidth={1} />
                <line
                    x1={x(mean)}
                    x2={x(mean)}
                    y1={curveTop}
                    y2={curveBottom}
                    stroke="currentColor"
                    strokeOpacity={0.6}
                    strokeWidth={1}
                    strokeDasharray="3 3"
                />
                <text x={meanX} y={curveTop + 8} textAnchor="start" className={cx("font-mono text-[10px]", inTooltip ? "fill-current" : "fill-text-tertiary")}>
                    {meanText}
                </text>
                {[0, Math.round(shown / 2), shown].map((day, i) => (
                    <text
                        key={day}
                        x={x(day)}
                        y={HEIGHT - 2}
                        textAnchor={i === 0 ? "start" : i === 2 ? "end" : "middle"}
                        className={cx("font-mono text-[10px]", inTooltip ? "fill-current opacity-70" : "fill-text-quaternary")}
                    >
                        {i === 0 ? t("profileExposure") : i === 2 ? t("profileDays", { days: day }) : day}
                    </text>
                ))}
            </svg>
            <figcaption className={cx("mt-1 text-xs", inTooltip ? "opacity-80" : "text-tertiary")}>{t("profileCaption")}</figcaption>
        </figure>
    );
};
