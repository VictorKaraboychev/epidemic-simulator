import { FlipBackward, PauseCircle, Play, Shuffle01 } from "@untitledui/icons";
import { startHistory } from "epidemic-engine/advanced";
import { useFormatter, useTranslations } from "use-intl";
import { Button } from "@/components/base/buttons/button";
import { Chip, ChipGroup } from "@/components/base/chip-group/chip-group";
import { Toggle } from "@/components/base/toggle/toggle";
import { Tooltip } from "@/components/base/tooltip/tooltip";
import { CHART_HEIGHT, SPEEDS } from "@/components/patterns/epidemic-simulator/constants";
import { EpidemicChart } from "@/components/patterns/epidemic-simulator/epidemic-chart";
import { seriesFor } from "@/components/patterns/epidemic-simulator/sird-style";
import type { EpidemicSimulation } from "@/hooks/use-epidemic-simulation";
import { cx } from "@/utils/cx";
import { DECIMAL_FORMAT, PERCENT_FORMAT } from "@/utils/format/number";

/** The home card's chart column: the epidemic curve with its legend and run summary, then the run controls. */
export const ChartPanel = ({ simulation, className }: { simulation: EpidemicSimulation; className?: string }) => (
    <div className={cx("min-w-0", className)}>
        <SimulationChart simulation={simulation} height={CHART_HEIGHT} />
        <RunControls simulation={simulation} className="mt-4 border-t border-secondary pt-4" />
    </div>
);

/** The epidemic curve with the model's series, and (unless `bare`) its line legend and the run summary below. */
export const SimulationChart = ({
    simulation,
    height,
    bare = false,
}: {
    simulation: EpidemicSimulation;
    height: number;
    /** Just the curve: the full page leaves out the legend line and run summary. */
    bare?: boolean;
}) => {
    const series = seriesFor(simulation.model);
    const modelName = simulation.model.name ?? simulation.model.id.toUpperCase();
    return (
        <>
            <EpidemicChart
                // Until the first run is ready, an empty day 0 keeps the axes in place.
                history={
                    simulation.history ??
                    startHistory(
                        series.map((item) => (item.index === 0 ? simulation.population : 0)),
                        0,
                    )
                }
                series={series}
                modelName={modelName}
                theory={simulation.theory}
                population={simulation.population}
                minDays={simulation.chartDays}
                height={height}
            />
            {!bare && (
                <div className="mt-3 flex flex-col gap-1.5 font-mono text-xs text-quaternary">
                    <ChartLegend modelName={modelName} />
                    <RunSummary simulation={simulation} />
                </div>
            )}
        </>
    );
};

/** Solid simulation lines, dashed theory lines. */
const ChartLegend = ({ modelName }: { modelName: string }) => {
    const t = useTranslations("simulator.theory");
    return (
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <li className="flex items-center gap-1.5">
                <svg aria-hidden="true" width="16" height="2" className="text-fg-tertiary">
                    <line x1="0" x2="16" y1="1" y2="1" stroke="currentColor" strokeWidth="2" />
                </svg>
                {t("legend")}
            </li>
            <li className="flex items-center gap-1.5">
                <svg aria-hidden="true" width="16" height="2" className="text-fg-quaternary">
                    <line x1="0" x2="16" y1="1" y2="1" stroke="currentColor" strokeWidth="1.5" strokeDasharray="4 4" />
                </svg>
                {t("dashed", { model: modelName })}
            </li>
        </ul>
    );
};

/** Peak so far; once the run ends, everyone ever infected and the deaths. Reserved height so nothing below moves. */
const RunSummary = ({ simulation }: { simulation: EpidemicSimulation }) => {
    const t = useTranslations("simulator.summary");
    const format = useFormatter();
    const { peak, finished, everInfected, deaths, topCasesShare } = simulation;

    return (
        <>
            <p aria-live="polite" className="min-h-9 sm:min-h-[18px]">
                {peak.count > 0 && t("peak", { count: peak.count, day: peak.day })}
                {finished && peak.count > 0 && (
                    <>
                        {" · "}
                        {t("everInfected", { percent: format.number(everInfected, PERCENT_FORMAT) })}
                        {" · "}
                        {t("deaths", { count: deaths })}
                    </>
                )}
            </p>
            {/* How uneven spread has been so far; its line is reserved so it appearing never moves anything. */}
            <p className="min-h-9 first-letter:uppercase sm:min-h-[18px]">
                {topCasesShare !== null && t("concentration", { share: format.number(topCasesShare, PERCENT_FORMAT) })}
            </p>
        </>
    );
};

/** Play/Pause, Reset, New network (its tooltip shows the seed it re-rolls), Auto run, and the setup hint. */
export const RunControls = ({
    simulation,
    className,
    showSpeed = false,
}: {
    simulation: EpidemicSimulation;
    className?: string;
    /** The full page adds playback speed (simulated days a second), at the right end of the row. */
    showSpeed?: boolean;
}) => {
    const t = useTranslations("simulator");
    const format = useFormatter();
    const { playing, canPlay, editable } = simulation;

    return (
        <div className={cx("flex flex-wrap items-center gap-x-4 gap-y-3", className)}>
            <div className="flex flex-wrap gap-2">
                <Button
                    size="sm"
                    iconLeading={playing ? PauseCircle : Play}
                    onClick={simulation.togglePlay}
                    isDisabled={!playing && !canPlay}
                    className="min-w-24"
                >
                    {playing ? t("actions.pause") : t("actions.play")}
                </Button>
                {/* Icon only, like New network: the tooltip names it. */}
                <Tooltip title={t("actions.reset")} description={t("resetDescription")} placement="top">
                    <Button
                        size="sm"
                        color="secondary"
                        iconLeading={FlipBackward}
                        aria-label={t("actions.reset")}
                        onClick={simulation.reset}
                        isDisabled={editable}
                    />
                </Tooltip>
                {/* Icon only: the tooltip names it and shows the seed it replaces. */}
                <Tooltip title={t("actions.newNetwork")} description={t("seedDescription", { seed: simulation.setup.seed })} placement="top">
                    <Button size="sm" color="secondary" iconLeading={Shuffle01} aria-label={t("actions.newNetwork")} onClick={simulation.newNetwork} />
                </Tooltip>
            </div>
            <Toggle size="sm" label={t("actions.autoRun")} isSelected={simulation.setup.autoRun} onChange={simulation.setAutoRun} />
            {/* With speed beside it, the hint takes what space is left (wrapping within it), so speed stays at the end. */}
            <p className={cx("text-xs text-quaternary", showSpeed && "min-w-40 flex-1 basis-0", !editable && "invisible")}>{t("setupHint")}</p>
            {showSpeed && (
                <div className="ml-auto flex shrink-0 items-center gap-2">
                    {/* The pace actually reached while playing (it can fall short on a large network), in a reserved width. */}
                    <span
                        title={simulation.actualSpeed !== null ? t("model.speedActualTitle") : undefined}
                        className={cx("min-w-[10ch] text-right font-mono text-xs tabular-nums", simulation.behind ? "text-warning-primary" : "text-quaternary")}
                    >
                        {simulation.actualSpeed !== null
                            ? t("model.speedActual", { days: format.number(simulation.actualSpeed, DECIMAL_FORMAT) })
                            : t("model.speedShort")}
                    </span>
                    <ChipGroup
                        aria-label={t("model.speedLabel")}
                        size="sm"
                        value={String(simulation.speed)}
                        onChange={(key) => simulation.setSpeed(Number(key))}
                    >
                        {SPEEDS.map((days) => (
                            <Chip key={days} id={String(days)}>
                                {t("model.speedOption", { days })}
                            </Chip>
                        ))}
                    </ChipGroup>
                </div>
            )}
        </div>
    );
};
