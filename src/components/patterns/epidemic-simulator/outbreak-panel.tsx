import { useState } from "react";
import { MAJOR_OUTBREAK_SHARE, type Spread } from "epidemic-engine/advanced";
import { useFormatter, useTranslations } from "use-intl";
import { Chip, ChipGroup } from "@/components/base/chip-group/chip-group";
import { Overline } from "@/components/base/heading/heading";
import { InfoTooltip } from "@/components/base/info-tooltip/info-tooltip";
import { SimulationChart } from "@/components/patterns/epidemic-simulator/chart-panel";
import { EnsembleChart } from "@/components/patterns/epidemic-simulator/ensemble-chart";
import { useEnsemble } from "@/hooks/use-ensemble";
import type { EpidemicSimulation } from "@/hooks/use-epidemic-simulation";
import { ENSEMBLE_RUNS, ENSEMBLE_YEARS, type EnsembleSummary } from "@/lib/epidemic/ensemble";
import { cx } from "@/utils/cx";
import { PERCENT_FORMAT } from "@/utils/format/number";

type View = "single" | "multiple";

/** The epidemic curve: this run's, or how `ENSEMBLE_RUNS` outbreaks with the same settings turn out. */
export const OutbreakPanel = ({ simulation, height }: { simulation: EpidemicSimulation; height: number }) => {
    const t = useTranslations("simulator.runs");
    const format = useFormatter();
    const [view, setView] = useState<View>("single");
    const many = view === "multiple";
    const { summary, stale, done, failed } = useEnsemble(simulation.ensemble, many);
    const total = ENSEMBLE_RUNS;

    const choose = (next: View) => {
        setView(next);
        // Auto run moves on to a new network after every run, which would start these over each time.
        if (next === "multiple" && simulation.setup.autoRun) simulation.setAutoRun(false);
    };

    return (
        <div>
            <div className="mb-2 flex min-h-6 flex-wrap items-center gap-x-4 gap-y-1">
                <div className="flex items-center gap-1">
                    <Overline role={many ? "status" : undefined}>
                        {!many ? t("oneTitle") : done < total && !failed ? t("progressTitle", { done, total }) : t("manyTitle", { total })}
                    </Overline>
                    {many && (
                        <InfoTooltip
                            label={t("infoLabel", { total })}
                            title={t("infoTitle")}
                            description={t("infoDescription", { total, share: format.number(MAJOR_OUTBREAK_SHARE, PERCENT_FORMAT), years: ENSEMBLE_YEARS })}
                        />
                    )}
                </div>
                <ChipGroup aria-label={t("viewLabel")} size="xs" value={view} onChange={(key) => choose(key as View)} className="ml-auto sm:order-1">
                    <Chip id="single">{t("single")}</Chip>
                    <Chip id="multiple">{t("multiple")}</Chip>
                </ChipGroup>
                {many && <p className="text-xs text-quaternary max-sm:w-full">{t("hint")}</p>}
            </div>
            {!many ? (
                <SimulationChart simulation={simulation} height={height} />
            ) : (
                <div className={cx("flex flex-col gap-4 transition-opacity duration-200 sm:flex-row sm:gap-8", stale && "opacity-40")}>
                    <div className="min-w-0 flex-1">
                        {summary ? (
                            <EnsembleChart
                                runs={summary.runs}
                                people={simulation.population}
                                current={simulation.history?.infected.subarray(0, simulation.history.length) ?? []}
                                height={height}
                                onWatch={simulation.watchRun}
                            />
                        ) : (
                            <p className="grid place-items-center font-mono text-xs text-quaternary" style={{ height }}>
                                {failed && t("failed")}
                            </p>
                        )}
                    </div>
                    <Outcomes summary={summary} waning={simulation.features.waning} />
                </div>
            )}
        </div>
    );
};

/** How the outbreaks turned out: how many took off, then the range each outcome falls in over those that did. */
const Outcomes = ({ summary, waning }: { summary: EnsembleSummary | null; waning: boolean }) => {
    const t = useTranslations("simulator.runs");
    const format = useFormatter();
    const percent = (value: number) => format.number(value, PERCENT_FORMAT);
    const count = (value: number) => format.number(Math.round(value));
    /** "94–145", "92–93%", or just "92%" when both ends read the same. */
    const range = (spread: Spread | undefined, show: (value: number) => string) => {
        if (!spread) return "–";
        const [low, high] = [show(spread.low), show(spread.high)];
        return low === high ? high : `${low.replace(/%$/, "")}–${high}`;
    };
    const major = summary?.major ?? undefined;
    const years = ENSEMBLE_YEARS;
    const ofRuns = (part: number | undefined) => (summary && part !== undefined ? t("ofRuns", { count: part, runs: summary.runs.length }) : "–");
    // Totals only cover the years they ran for, which matters once any were stopped.
    const stopped = summary !== null && summary.ongoing > 0;
    const rows: [label: string, value: string][] = [
        [t("tookOff"), ofRuns(summary?.tookOff)],
        ...(waning || stopped ? [[t("ongoing", { years }), ofRuns(summary?.ongoing)] as [string, string]] : []),
        [stopped ? t("everInfectedWithin", { years }) : t("everInfected"), range(major?.everInfected, percent)],
        [t("peak"), range(major?.peak, percent)],
        [t("peakDay"), range(major?.peakDay, count)],
        [stopped ? t("deathsWithin", { years }) : t("deaths"), range(major?.deaths, count)],
    ];

    return (
        <table aria-label={t("outcomes")} className="w-full shrink-0 self-start text-sm sm:w-72">
            <tbody>
                {rows.map(([label, value]) => (
                    <tr key={label} className="border-b border-secondary last:border-0">
                        <th scope="row" className="py-1 text-left font-normal text-secondary">
                            {label}
                        </th>
                        <td className="py-1 text-right font-mono whitespace-nowrap text-primary tabular-nums">{value}</td>
                    </tr>
                ))}
            </tbody>
        </table>
    );
};
