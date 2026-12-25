import { type Group, type PathogenId, type PathogenProfile, type PopulationGroup, baseGroupOf, fatalityGroups } from "epidemic-engine/advanced";
import { useFormatter, useTranslations } from "use-intl";
import { Chip, ChipGroup } from "@/components/base/chip-group/chip-group";
import { Overline } from "@/components/base/heading/heading";
import { InfoTooltip } from "@/components/base/info-tooltip/info-tooltip";
import { SourceMarkers, ValueSources } from "@/components/patterns/epidemic-simulator/sources";
import type { SimulationSettings } from "@/hooks/use-epidemic-simulation";
import { AGES_CITATION, averageFatality, usesAges } from "@/lib/epidemic/ages";
import { citationNumber } from "@/lib/epidemic/catalog";
import { PERCENT_FORMAT } from "@/utils/format/number";

/** A group's rate as its source gives it: a point estimate, or a bound ("< 1%", "> 50%"). */
const useRate = () => {
    const t = useTranslations("simulator.populations");
    const format = useFormatter();
    return (group: PopulationGroup<Group>, value = group.ifr!.value) => {
        const rate = format.number(value, PERCENT_FORMAT);
        const bound = group.ifr!.bound;
        return bound ? t(`bound.${bound}`, { rate }) : rate;
    };
};

/**
 * Fatality for groups within the population, for diseases with published data: everyone (each person at their own age's
 * rate, where there are rates by age), or everyone at the rate of one of the groups the disease has data for (they
 * needn't be ages, and needn't be complete). Without data the content is hidden but keeps
 * its space, and the chips' space is reserved for the most groups any disease has, so nothing shifts.
 */
export const PopulationPicker = ({
    simulation,
    onOpenSources,
    className,
}: {
    simulation: SimulationSettings;
    onOpenSources: () => void;
    className?: string;
}) => {
    const t = useTranslations("simulator.populations");
    const { preset, populationGroup: population } = simulation;
    const groups = fatalityGroups(preset);

    return (
        <div className={className}>
            {/* Always shown: everyone is a group too, so a disease without group data offers just "Everyone". */}
            <div>
                <div className="mb-3 flex items-center gap-1">
                    <Overline>{t("label")}</Overline>
                    <PopulationInfo preset={preset} />
                </div>
                {/* Two rows reserved: "All" plus up to four groups. */}
                <div className="min-h-[4.25rem]">
                    <ChipGroup
                        aria-label={t("groupLabel")}
                        size="sm"
                        value={population}
                        isDisabled={!preset}
                        onChange={(key) => simulation.choosePopulation(key as Group)}
                    >
                        {(["all", ...groups.map((group) => group.id)] as Group[]).map((id) => (
                            <Chip key={id} id={id}>
                                {/* The base group's chip names who its numbers cover ("Under 5" for RSV), not always "Everyone". */}
                                {t(`items.${id === "all" && preset ? baseGroupOf(preset).id : id}`)}
                            </Chip>
                        ))}
                    </ChipGroup>
                </div>
                {/* Fixed height: switching presets or groups never moves the parameters below. */}
                <div className="mt-3 min-h-10" aria-live="polite">
                    <p className="text-sm text-tertiary">
                        <PopulationSummary preset={preset} population={population} onOpenSources={onOpenSources} />
                    </p>
                </div>
            </div>
        </div>
    );
};

/** The disease's population data as a sentence, with citation numbers matching the reference list (built from the data). */
const PopulationInfo = ({ preset }: { preset: PathogenProfile | null }) => {
    const t = useTranslations("simulator.populations");
    const tPresets = useTranslations("simulator.presets");
    const rate = useRate();
    const groups = fatalityGroups(preset);
    const kind = preset?.populations.kind ?? "age";
    const description = !preset
        ? t("infoCustom")
        : groups.length === 0
          ? t("infoNoGroups", { disease: tPresets(`items.${preset.id as PathogenId}`), kind: t(`kinds.${kind}`), covers: baseGroupOf(preset).covers })
          : t("infoDescription", {
                disease: tPresets(`items.${preset.id as PathogenId}`),
                measure: t(`measures.${preset.populations.measure}`),
                kind: t(`kinds.${kind}`),
                rows: groups.map((group) => t("infoRow", { covers: group.covers, ifr: rate(group), source: citationNumber(group.ifr!.citation!) })).join(", "),
            });
    return <InfoTooltip label={t("infoLabel")} title={t(`infoTitle.${kind}`)} description={description} />;
};

/** The fatality the chosen group implies (for "Everyone", the average over their ages), with its citations. */
export const PopulationSummary = ({ preset, population, onOpenSources }: { preset: PathogenProfile | null; population: Group; onOpenSources?: () => void }) => {
    const t = useTranslations("simulator.populations");
    const format = useFormatter();
    const rate = useRate();

    if (!preset) return <>{t("customSummary")}</>;
    const { measure, kind } = preset.populations;
    const group = fatalityGroups(preset).find((item) => item.id === population);
    const everyone = baseGroupOf(preset);
    if (!group && !everyone.ifr) return <>{t("noFatality")}</>;
    if (usesAges(preset, population)) {
        const rates = fatalityGroups(preset).map((item) => item.ifr!);
        return (
            <>
                {t(`agesSummary.${measure}`, { ifr: format.number(averageFatality(preset), PERCENT_FORMAT) })}
                <SourceMarkers sources={[AGES_CITATION]} onOpen={onOpenSources} />
                <ValueSources values={rates} onOpen={onOpenSources} />
            </>
        );
    }

    const text = group
        ? t(`${kind === "age" ? "ageSummary" : "groupSummary"}.${measure}`, { covers: group.covers, ifr: rate(group) })
        : t(`baseSummary.${measure}`, {
              who: everyone.id === "all" ? t("everyoneWho", { covers: everyone.covers }) : t(`items.${everyone.id}`),
              ifr: rate(everyone),
          });

    return (
        <>
            {text}
            <ValueSources values={[(group ?? everyone).ifr!]} onOpen={onOpenSources} />
        </>
    );
};
