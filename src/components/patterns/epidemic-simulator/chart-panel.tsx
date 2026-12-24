import { FlipBackward, PauseCircle, Play, Shuffle01 } from "@untitledui/icons";
import { startHistory } from "epidemic-engine/advanced";
import { useFormatter, useTranslations } from "use-intl";
import { Button } from "@/components/base/buttons/button";
import { Chip, ChipGroup } from "@/components/base/chip-group/chip-group";
import { Toggle } from "@/components/base/toggle/toggle";
import { Tooltip } from "@/components/base/tooltip/tooltip";
import { SPEEDS } from "@/components/patterns/epidemic-simulator/constants";
import { EpidemicChart } from "@/components/patterns/epidemic-simulator/epidemic-chart";
import { seriesFor } from "@/components/patterns/epidemic-simulator/sird-style";
import type { EpidemicSimulation } from "@/hooks/use-epidemic-simulation";
import { cx } from "@/utils/cx";
import { DECIMAL_FORMAT } from "@/utils/format/number";

/** The epidemic curve with the model's series. */
export const SimulationChart = ({ simulation, height }: { simulation: EpidemicSimulation; height: number }) => {
    const series = seriesFor(simulation.model);
    return (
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
            modelName={simulation.model.name ?? simulation.model.id.toUpperCase()}
            theory={simulation.theory}
            population={simulation.population}
            minDays={simulation.chartDays}
            height={height}
        />
    );
};

/** Play/Pause, Reset, New network (its tooltip shows the seed it re-rolls), Auto run, the setup hint and the speed. */
export const RunControls = ({ simulation, className }: { simulation: EpidemicSimulation; className?: string }) => {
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
            {/* The hint takes what space is left (wrapping within it), so speed stays at the end. */}
            <p className={cx("min-w-40 flex-1 basis-0 text-xs text-quaternary", !editable && "invisible")}>{t("setupHint")}</p>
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
                <ChipGroup aria-label={t("model.speedLabel")} size="sm" value={String(simulation.speed)} onChange={(key) => simulation.setSpeed(Number(key))}>
                    {SPEEDS.map((days) => (
                        <Chip key={days} id={String(days)}>
                            {t("model.speedOption", { days })}
                        </Chip>
                    ))}
                </ChipGroup>
            </div>
        </div>
    );
};
