import { useFormatter, useTranslations } from "use-intl";
import { Chip, ChipGroup } from "@/components/base/chip-group/chip-group";
import type { SimulationSettings } from "@/hooks/use-epidemic-simulation";
import { POPULATION_SIZES } from "@/lib/epidemic/simulation-config";
import { cx } from "@/utils/cx";

/**
 * How many people the network has, beside the network itself (each size builds a new one; the canvas says so while
 * it builds). Compact, to sit at the end of the legend row.
 */
export const PopulationSize = ({ simulation, className }: { simulation: SimulationSettings; className?: string }) => {
    const t = useTranslations("simulator.model");
    const format = useFormatter();
    return (
        <div className={cx("flex items-center gap-2", className)}>
            <span aria-hidden="true" className="font-mono text-xs text-quaternary">
                {t("peopleLabel")}
            </span>
            <ChipGroup
                aria-label={t("peopleAriaLabel")}
                size="xs"
                value={String(simulation.setup.people)}
                onChange={(key) => simulation.setPeople(Number(key))}
                className="gap-1"
            >
                {POPULATION_SIZES.map((size) => (
                    <Chip key={size} id={String(size)}>
                        {format.number(size, { notation: "compact" })}
                    </Chip>
                ))}
            </ChipGroup>
        </div>
    );
};
