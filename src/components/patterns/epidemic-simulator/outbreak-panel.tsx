import { type ReactNode, useState } from "react";
import { MAJOR_OUTBREAK_SHARE, type Spread } from "epidemic-engine/advanced";
import { useFormatter, useTranslations } from "use-intl";
import { Chip, ChipGroup } from "@/components/base/chip-group/chip-group";
import { Overline } from "@/components/base/heading/heading";
import { InfoTooltip } from "@/components/base/info-tooltip/info-tooltip";
import { SimulationChart } from "@/components/patterns/epidemic-simulator/chart-panel";
import { CHART_ENSEMBLE } from "@/components/patterns/epidemic-simulator/constants";
import { EnsembleChart } from "@/components/patterns/epidemic-simulator/ensemble-chart";
import { compartmentColor } from "@/components/patterns/epidemic-simulator/sird-style";
import { useEnsemble } from "@/hooks/use-ensemble";
import type { EpidemicSimulation } from "@/hooks/use-epidemic-simulation";
import { ENSEMBLE_RUNS, ENSEMBLE_YEARS, type EnsembleSummary } from "@/lib/epidemic/ensemble";
import { cx } from "@/utils/cx";
import { PERCENT_FORMAT } from "@/utils/format/number";

type View = "one" | "many";

/** The epidemic curve: this run's, or how `ENSEMBLE_RUNS` outbreaks with the same settings turn out. */
export const OutbreakPanel = ({ simulation, height }: { simulation: EpidemicSimulation; height: number }) => {
    const t = useTranslations("simulator.runs");
    const format = useFormatter();
    const [view, setView] = useState<View>("one");
    const many = view === "many";
    const { summary, stale, done, failed } = useEnsemble(simulation.ensemble, many);
    const total = ENSEMBLE_RUNS;

    const choose = (next: View) => {
        setView(next);
        // Auto run moves on to a new network after every run, which would start these over each time.
        if (next === "many" && simulation.setup.autoRun) simulation.setAutoRun(false);
    };

    return (
        <div>
            <div className="mb-2 flex min-h-6 flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <div className="flex items-center gap-1">
                    <Overline>{many ? t("manyTitle") : t("oneTitle")}</Overline>
                    {many && (
                        <InfoTooltip
                            label={t("infoLabel", { total })}
                            title={t("infoTitle", { total })}
                            description={t("infoDescription", { share: format.number(MAJOR_OUTBREAK_SHARE, PERCENT_FORMAT), years: ENSEMBLE_YEARS })}
                        />
                    )}
                </div>
                {many && <Legend />}
                <ChipGroup aria-label={t("viewLabel")} size="xs" value={view} onChange={(key) => choose(key as View)} className="ml-auto sm:order-1">
                    <Chip id="one">{t("one")}</Chip>
                    <Chip id="many">{t("many", { total })}</Chip>
                </ChipGroup>
            </div>
            {!many ? (
                <SimulationChart simulation={simulation} height={height} />
            ) : (
                <div className="flex flex-col gap-4 sm:flex-row sm:gap-6">
                    <div className={cx("min-w-0 flex-1 transition-opacity duration-200", stale && "opacity-40")}>
                        {summary?.major ? (
                            <EnsembleChart
                                bands={summary.major.bands}
                                runs={summary.runs}
                                stopped={summary.ongoing > 0}
                                current={simulation.history?.infected.subarray(0, simulation.history.length) ?? []}
                                minDays={simulation.chartDays}
                                height={height}
                            />
                        ) : (
                            <p className="grid place-items-center font-mono text-xs text-quaternary" style={{ height }}>
                                {failed ? t("failed") : summary && done === total ? t("noneTookOff") : t("progress", { done, total })}
                            </p>
                        )}
                    </div>
                    <Outcomes
                        summary={summary}
                        waning={simulation.features.waning}
                        stale={stale}
                        progress={done < total && !failed ? t("progress", { done, total }) : null}
                    />
                </div>
            )}
        </div>
    );
};

/** What the lines and shades are. */
const Legend = () => {
    const t = useTranslations("simulator.runs");
    const color = compartmentColor("i");
    const swatch = (opacity: number) => <span aria-hidden="true" className="h-2.5 w-4 rounded-xs" style={{ backgroundColor: color, opacity }} />;
    const items: { key: "median" | "middle50" | "middle95" | "one"; mark: ReactNode }[] = [
        { key: "median", mark: <span aria-hidden="true" className="h-0.5 w-4 rounded-full" style={{ backgroundColor: color }} /> },
        // The middle 50% lies over the middle 95%, so its shade is both.
        { key: "middle50", mark: swatch(1 - (1 - CHART_ENSEMBLE.opacity50) * (1 - CHART_ENSEMBLE.opacity95)) },
        { key: "middle95", mark: swatch(CHART_ENSEMBLE.opacity95) },
        { key: "one", mark: <span aria-hidden="true" className="h-px w-4 bg-fg-primary" /> },
    ];
    return (
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs text-quaternary max-sm:order-1 max-sm:w-full sm:ml-auto">
            {items.map(({ key, mark }) => (
                <li key={key} className="flex items-center gap-1.5">
                    {mark}
                    {t(key)}
                </li>
            ))}
        </ul>
    );
};

/**
 * How the outbreaks turned out: the share that fizzled and, where immunity wanes, that were still going when stopped;
 * then each outcome's median and middle 95% over those that took off.
 */
const Outcomes = ({ summary, waning, stale, progress }: { summary: EnsembleSummary | null; waning: boolean; stale: boolean; progress: string | null }) => {
    const t = useTranslations("simulator.runs");
    const format = useFormatter();
    const percent = (value: number) => format.number(value, PERCENT_FORMAT);
    const count = (value: number) => format.number(Math.round(value));
    const major = summary?.major;
    const years = ENSEMBLE_YEARS;
    // Totals only cover the years they ran for, which matters once any were stopped.
    const stopped = summary !== null && summary.ongoing > 0;
    const outcome = (label: string, spread: Spread | undefined, show: (value: number) => string) => ({
        label,
        value: spread ? show(spread.median) : "–",
        range: spread ? t("range", { low: show(spread.low), high: show(spread.high) }) : "",
    });
    const rows = [
        { label: t("fizzled"), value: summary ? percent(summary.fizzled) : "–", range: "" },
        ...(waning || stopped ? [{ label: t("ongoing", { years }), value: summary ? percent(summary.ongoing) : "–", range: "" }] : []),
        outcome(stopped ? t("everInfectedWithin", { years }) : t("everInfected"), major?.everInfected, percent),
        outcome(t("peak"), major?.peak, percent),
        outcome(t("peakDay"), major?.peakDay, count),
        outcome(stopped ? t("deathsWithin", { years }) : t("deaths"), major?.deaths, count),
    ];

    return (
        <div className={cx("w-full shrink-0 transition-opacity duration-200 sm:w-80", stale && "opacity-40")}>
            <table aria-label={t("outcomes")} className="w-full text-sm">
                <thead>
                    <tr className="font-mono text-xs text-quaternary">
                        <td>
                            <span role="status">{progress}</span>
                        </td>
                        <th scope="col" className="pb-1 text-right font-normal">
                            {t("median")}
                        </th>
                        <th scope="col" className="w-[14ch] pb-1 text-right font-normal">
                            {t("middle95")}
                        </th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((row) => (
                        <tr key={row.label}>
                            <th scope="row" className="py-0.75 text-left font-normal text-secondary">
                                {row.label}
                            </th>
                            <td className="text-right font-mono text-primary tabular-nums">{row.value}</td>
                            <td className="text-right font-mono text-xs text-quaternary tabular-nums">{row.range}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
};
