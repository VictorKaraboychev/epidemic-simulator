import type { PathogenId, PathogenProfile } from "epidemic-engine/advanced";
import { useFormatter, useTranslations } from "use-intl";
import { Chip, ChipGroup } from "@/components/base/chip-group/chip-group";
import { Overline } from "@/components/base/heading/heading";
import { InfoTooltip } from "@/components/base/info-tooltip/info-tooltip";
import { presetNote } from "@/components/patterns/epidemic-simulator/preset-note";
import type { SimulationSettings } from "@/hooks/use-epidemic-simulation";
import { VISIBLE_PATHOGENS } from "@/lib/epidemic/catalog";
import { cx } from "@/utils/cx";
import { DECIMAL_FORMAT } from "@/utils/format/number";

/** The chip id for "no preset". */
const CUSTOM = "custom";

/**
 * The pathogen (disease presets): choosing one sets every slider from published values. The values and their sources live in each
 * slider's tooltip (see `useParameterHelp`), so this only names the choice and warns when the network can't reach the
 * disease's R₀.
 */
export const PresetPicker = ({
    simulation,
    className,
    presets = VISIBLE_PATHOGENS,
}: {
    simulation: SimulationSettings;
    className?: string;
    /** The diseases offered as chips (the home card offers fewer, so they fit one row). */
    presets?: readonly PathogenProfile[];
}) => {
    const t = useTranslations("simulator.presets");
    const format = useFormatter();
    const { preset, maxR0 } = simulation;
    const note = presetNote(preset, maxR0);

    return (
        <div className={cx("min-w-0", className)}>
            <div className="mb-3 flex items-center gap-1">
                <Overline>{t("label")}</Overline>
                <InfoTooltip label={t("infoLabel")} title={t("infoTitle")} description={t("infoDescription")} />
            </div>
            <ChipGroup
                aria-label={t("label")}
                size="sm"
                value={preset?.id ?? CUSTOM}
                onChange={(key) => simulation.choosePreset(key === CUSTOM ? null : (key as PathogenId))}
            >
                {presets.map((item) => (
                    <Chip key={item.id} id={item.id}>
                        {t(`items.${item.id as PathogenId}`)}
                    </Chip>
                ))}
                <Chip id={CUSTOM}>{t("custom")}</Chip>
            </ChipGroup>
            {/* Two lines reserved (the ceiling warning can wrap), so switching presets never moves what's below. */}
            <p className={cx("mt-3 min-h-10 text-xs", note.capped ? "text-warning-primary" : "text-tertiary")} aria-live="polite">
                {note.key === "capped" ? t("capped", { max: format.number(maxR0, DECIMAL_FORMAT) }) : t(note.key)}
            </p>
        </div>
    );
};
