import { XClose } from "@untitledui/icons";
import type { SeirdModel } from "epidemic-engine/advanced";
import { useTranslations } from "use-intl";
import { type Series, seriesFor } from "@/components/patterns/epidemic-simulator/sird-style";
import { cx } from "@/utils/cx";

/** A compartment's legend key, in the shape the network draws it. */
const Key = ({ series }: { series: Series }) =>
    series.waning ? (
        // Fades from the compartment's colour to susceptible, as its protection wanes.
        <span
            aria-hidden="true"
            className="h-2 w-4 rounded-full bg-linear-to-r to-sir-s"
            style={{ "--tw-gradient-from": series.color } as React.CSSProperties}
        />
    ) : series.shape === "cross" ? (
        <XClose aria-hidden="true" className="-mx-0.5 size-3" style={{ color: series.color }} strokeWidth={3.5} />
    ) : series.shape === "ring" ? (
        <span aria-hidden="true" className="size-2 rounded-full ring-[1.5px] ring-inset" style={{ "--tw-ring-color": series.color } as React.CSSProperties} />
    ) : (
        <span aria-hidden="true" className="size-2 rounded-full" style={{ backgroundColor: series.color }} />
    );

/** The network's legend: every compartment of the model, initial infected, and superspreaders (space kept when off). */
export const NetworkLegend = ({ model, superspreaders, className }: { model: SeirdModel; superspreaders: boolean; className?: string }) => {
    const t = useTranslations("figure");
    return (
        <ul className={cx("flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs text-quaternary", className)}>
            {seriesFor(model).map((series) => (
                <li key={series.key} className="flex items-center gap-1.5">
                    <Key series={series} />
                    {t(series.label)}
                </li>
            ))}
            <li className="flex items-center gap-1.5">
                <span aria-hidden="true" className="size-2.5 rounded-full ring-[1.5px] ring-fg-primary" />
                {t("initialInfected")}
            </li>
            <li className={cx("flex items-center gap-1.5", !superspreaders && "invisible")} aria-hidden={!superspreaders}>
                <span aria-hidden="true" className="size-2 rounded-full bg-sir-s ring-[1.5px] ring-sir-s/50 ring-offset-1 ring-offset-page" />
                {t("superspreader")}
            </li>
        </ul>
    );
};
