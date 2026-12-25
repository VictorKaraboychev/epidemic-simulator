import type { ReactNode } from "react";
import { type Cited, type PathogenId, type PathogenProfile, type Protection, hasOutcomeSpecificPeriods, simulatedCoverage } from "epidemic-engine/advanced";
import { useFormatter, useTranslations } from "use-intl";
import { PopulationSummary } from "@/components/patterns/epidemic-simulator/population-picker";
import { presetFigures } from "@/components/patterns/epidemic-simulator/preset-figures";
import { PlainCitations, SourceMarkers, ValueSources } from "@/components/patterns/epidemic-simulator/sources";
import type { SimulationSettings } from "@/hooks/use-epidemic-simulation";
import type { SimulationParam } from "@/lib/epidemic/simulation-config";
import { PERCENT_FORMAT } from "@/utils/format/number";

/** Catalog lines (under `simulator.presets.details`) a slider's source can quote. */
type DetailLine = "r0" | "infectious" | "latent" | "immunity" | "vaccine" | "coverage" | "superspreading";

/**
 * Where a slider's starting value comes from, for the chosen disease: the catalog line that words it and the cited
 * values behind it. Null where the disease publishes nothing for it (or the slider isn't set by presets).
 */
const sourceOf = (
    preset: PathogenProfile,
    parameter: SimulationParam,
): { line: DetailLine | "fades" | "fatality" | "reinfection" | "breakthrough"; values: Cited[] } | null => {
    const { values, immunity, vaccination } = preset;
    const vaccine = vaccination && !("none" in vaccination) ? vaccination : null;
    switch (parameter) {
        case "beta":
            return { line: "r0", values: [values.r0] };
        case "latentDays":
            return values.latentDays ? { line: "latent", values: [values.latentDays] } : null;
        case "recoveryDays":
            return { line: "infectious", values: [values.infectiousDays] };
        case "deathDays":
            return { line: "infectious", values: [values.fatalInfectiousDays] };
        case "infectiousnessHalfLife":
            return values.infectiousnessHalfLife && values.generationInterval
                ? { line: "fades", values: [values.infectiousnessHalfLife, values.generationInterval] }
                : null;
        case "ifr":
            return { line: "fatality", values: [] };
        case "immunityDelay":
        case "immunityHalfLife":
            return immunity && (immunity.halfLife || immunity.lifelong)
                ? { line: "immunity", values: [immunity.delay, immunity.halfLife].filter((value) => value !== undefined) }
                : null;
        case "immunityDeathProtection":
        case "immunitySpreadProtection":
            return immunity && (immunity.deathProtection || immunity.spreadProtection) ? { line: "reinfection", values: [] } : null;
        case "vaccineCoverage":
            return vaccine ? { line: "coverage", values: [] } : null;
        case "vaccineEfficacy":
        case "vaccineHalfLife":
            return vaccine
                ? { line: "vaccine", values: [vaccine.efficacy, ...(vaccine.halfLife ? [vaccine.halfLife] : [])].filter((value) => value !== undefined) }
                : null;
        case "vaccineDeathProtection":
        case "vaccineSpreadProtection":
            return vaccine && (vaccine.deathProtection || vaccine.spreadProtection) ? { line: "breakthrough", values: [] } : null;
        case "dispersion":
            return values.dispersion ? { line: "superspreading", values: [values.dispersion] } : null;
        default:
            return null;
    }
};

/**
 * Each slider's tooltip: what it does, and, with a disease chosen, the published value it starts from with its
 * reference numbers (matching the list at the bottom) and any caveat. So the presets section needn't repeat them.
 */
export const useParameterHelp = (simulation: SimulationSettings) => {
    const tHelp = useTranslations("simulator.help");
    return (parameter: SimulationParam): ReactNode => (
        <>
            {tHelp(parameter as never)}
            {simulation.preset && <ParameterSource simulation={simulation} preset={simulation.preset} parameter={parameter} />}
        </>
    );
};

const ParameterSource = ({ simulation, preset, parameter }: { simulation: SimulationSettings; preset: PathogenProfile; parameter: SimulationParam }) => {
    const t = useTranslations("simulator.presets");
    const tPopulations = useTranslations("simulator.populations");
    const format = useFormatter();
    const source = sourceOf(preset, parameter);
    if (!source) return null;
    const figures = presetFigures(preset, format.number, (rate, bound) => tPopulations(`bound.${bound}`, { rate }));
    // Not every disease has every line (only those with a value for it), so the key is checked by `sourceOf`, not the type.
    const detail = (line: DetailLine) => (t as unknown as (key: string, values: Record<string, string>) => string)(`details.${preset.id}.${line}`, figures);

    let text: ReactNode;
    switch (source.line) {
        case "fatality":
            text = <PopulationSummary preset={preset} population={simulation.populationGroup} />;
            break;
        case "fades":
            text = t("fitted", { generationInterval: figures.generationInterval });
            break;
        case "reinfection":
        case "breakthrough":
            text = <ProtectionLine kind={source.line} protection={source.line === "reinfection" ? preset.immunity! : (preset.vaccination as Protection)} />;
            break;
        case "immunity":
            text = (
                <>
                    {detail("immunity")}
                    {typeof preset.immunity?.lifelong === "string" && <SourceMarkers sources={[preset.immunity.lifelong]} />}
                </>
            );
            break;
        case "coverage":
            text = (
                <>
                    {detail("coverage")}
                    <ValueSources values={[simulatedCoverage(preset, simulation.populationGroup)!]} />
                </>
            );
            break;
        case "infectious":
            text = (
                <>
                    {t("infectious", { infectious: detail("infectious") })}
                    {parameter === "deathDays" && !hasOutcomeSpecificPeriods(preset) && `; ${t("sharedPeriod")}`}
                </>
            );
            break;
        default:
            text = detail(source.line);
    }

    return (
        <PlainCitations value>
            <span className="mt-2 block border-t border-white/15 pt-2">
                <span className="font-semibold text-white">{t(`items.${preset.id as PathogenId}`)}</span>
                {" · "}
                {text}
                <ValueSources values={source.values} />
            </span>
        </PlainCitations>
    );
};

/** What protection still does for people infected anyway (a breakthrough or a reinfection), where it's published. */
const ProtectionLine = ({
    kind,
    protection,
}: {
    kind: "breakthrough" | "reinfection";
    protection: Pick<Protection, "deathProtection" | "spreadProtection">;
}) => {
    const t = useTranslations("simulator.presets");
    const format = useFormatter();
    const values = [protection.deathProtection, protection.spreadProtection].filter((value) => value !== undefined);
    const parts = [
        protection.deathProtection && t("lessDeadly", { share: format.number(protection.deathProtection.value, PERCENT_FORMAT) }),
        protection.spreadProtection && t("lessInfectious", { share: format.number(protection.spreadProtection.value, PERCENT_FORMAT) }),
    ].filter(Boolean);
    return (
        <>
            {t(kind, { protections: parts.join(", ") })}
            <ValueSources values={values} />
        </>
    );
};
