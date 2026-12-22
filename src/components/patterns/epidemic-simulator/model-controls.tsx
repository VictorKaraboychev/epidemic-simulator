import type { ReactNode } from "react";
import { XClose } from "@untitledui/icons";
import { CONTACTS_CITATION, type ModelFeatures, type PathogenId, SUPERSPREADING_CITATION } from "epidemic-engine/advanced";
import { Focusable } from "react-aria-components";
import { useFormatter, useTranslations } from "use-intl";
import { InfoTooltip } from "@/components/base/info-tooltip/info-tooltip";
import { Slider, SliderGroup } from "@/components/base/slider/slider";
import { Toggle } from "@/components/base/toggle/toggle";
import { Tooltip } from "@/components/base/tooltip/tooltip";
import { useParameterHelp } from "@/components/patterns/epidemic-simulator/parameter-help";
import { compartmentColor } from "@/components/patterns/epidemic-simulator/sird-style";
import { PlainCitations, SourceMarkers } from "@/components/patterns/epidemic-simulator/sources";
import type { SimulationSettings } from "@/hooks/use-epidemic-simulation";
import { citationNumber } from "@/lib/epidemic/catalog";
import { type LifelongParam, PARAMETERS, type SimulationParam, halfLifeOf } from "@/lib/epidemic/simulation-config";
import { cx } from "@/utils/cx";
import { DAYS_FORMAT, DECIMAL_FORMAT, PERCENT_FORMAT } from "@/utils/format/number";

/** The full simulator's model settings: waning immunity, vaccination and superspreading. */
export const ModelControls = ({ simulation, onOpenSources, className }: { simulation: SimulationSettings; onOpenSources: () => void; className?: string }) => {
    const t = useTranslations("simulator.model");
    const tPresets = useTranslations("simulator.presets");
    const tControls = useTranslations("simulator.controls");
    const format = useFormatter();
    const { preset, availableFeatures } = simulation;
    const diseaseName = preset ? tPresets(`items.${preset.id as PathogenId}`) : "";

    /** Why a feature is off for this disease (with a citation when the reason is published). */
    const unavailableNote = (feature: keyof ModelFeatures) =>
        feature === "vaccination" && preset?.vaccination && "none" in preset.vaccination ? (
            <>
                {t("noVaccine", { disease: diseaseName })}
                <SourceMarkers sources={[preset.vaccination.none]} onOpen={onOpenSources} />
            </>
        ) : (
            t("unavailable", { disease: diseaseName })
        );
    /** Protection sliders read "Lifelong" at their end, where protection never wanes. */
    const halfLifeValue = (parameter: LifelongParam) => (value: number) =>
        Number.isFinite(halfLifeOf(value, parameter)) ? format.number(value, DAYS_FORMAT) : t("lifelongValue");
    /** Protection for people infected anyway (a breakthrough, a reinfection): against death, and against passing it on. */
    const protectionSliders = (source: "vaccine" | "immunity", compartment: string): FeatureSlider[] => [
        {
            parameter: `${source}DeathProtection`,
            sliderLabel: t("deathProtection"),
            sliderSuffix: t(`deathProtectionSuffix.${source}`),
            sliderKey: <XClose aria-hidden="true" className="-mx-0.5 size-3 shrink-0 text-sir-d" strokeWidth={3.5} />,
            color: compartmentColor(compartment),
            formatOptions: PERCENT_FORMAT,
        },
        {
            parameter: `${source}SpreadProtection`,
            sliderLabel: t("spreadProtection"),
            sliderSuffix: t(`spreadProtectionSuffix.${source}`),
            sliderKey: <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-sir-i" />,
            color: compartmentColor(compartment),
            formatOptions: PERCENT_FORMAT,
        },
    ];
    const vaccineKey = <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-sir-v" />;

    return (
        <div className={cx("flex flex-col gap-5", className)}>
            <FeatureControl
                simulation={simulation}
                feature="waning"
                label={t("waning")}
                info={<InfoTooltip label={t("waningInfoLabel")} title={t("waning")} description={t("waningInfo")} />}
                sliders={[
                    {
                        parameter: "immunityDelay",
                        sliderLabel: t("immunityDelay"),
                        sliderSuffix: t("immunityDelaySuffix"),
                        formatValue: halfLifeValue("immunityDelay"),
                        sliderKey: <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-sir-r" />,
                        color: compartmentColor("r"),
                    },
                    {
                        parameter: "immunityHalfLife",
                        sliderLabel: t("halfLife"),
                        sliderSuffix: t("halfLifeSuffix"),
                        formatValue: halfLifeValue("immunityHalfLife"),
                        sliderKey: <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-linear-to-r from-sir-r to-sir-s" />,
                        color: compartmentColor("r"),
                    },
                    ...protectionSliders("immunity", "r"),
                ]}
                available={availableFeatures.waning}
                unavailableNote={unavailableNote("waning")}
            />

            <FeatureControl
                simulation={simulation}
                feature="vaccination"
                label={t("vaccination")}
                info={<InfoTooltip label={t("vaccinationInfoLabel")} title={t("vaccination")} description={t("vaccinationInfo")} />}
                sliders={[
                    {
                        parameter: "vaccineCoverage",
                        sliderLabel: t("coverage"),
                        sliderSuffix: t("coverageSuffix"),
                        sliderKey: vaccineKey,
                        color: compartmentColor("v"),
                        formatOptions: PERCENT_FORMAT,
                    },
                    {
                        parameter: "vaccineEfficacy",
                        sliderLabel: t("efficacy"),
                        sliderSuffix: t("efficacySuffix"),
                        sliderKey: vaccineKey,
                        color: compartmentColor("v"),
                        formatOptions: PERCENT_FORMAT,
                    },
                    {
                        parameter: "vaccineHalfLife",
                        sliderLabel: t("halfLife"),
                        sliderSuffix: t("vaccineHalfLifeSuffix"),
                        formatValue: halfLifeValue("vaccineHalfLife"),
                        sliderKey: <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-linear-to-r from-sir-v to-sir-s" />,
                        color: compartmentColor("v"),
                    },
                    ...protectionSliders("vaccine", "v"),
                ]}
                available={availableFeatures.vaccination}
                unavailableNote={unavailableNote("vaccination")}
            />

            <FeatureControl
                simulation={simulation}
                feature="superspreading"
                label={tControls("superspreaders")}
                info={
                    <InfoTooltip
                        label={tControls("superspreadersInfoLabel")}
                        title={tControls("superspreaders")}
                        description={tControls("superspreadersInfo", {
                            source: citationNumber(SUPERSPREADING_CITATION),
                            contacts: citationNumber(CONTACTS_CITATION),
                        })}
                    />
                }
                sliders={[
                    {
                        parameter: "dispersion",
                        sliderLabel: tControls("dispersion"),
                        sliderSuffix: tControls("dispersionSuffix"),
                        sliderKey: <span aria-hidden="true" className="size-2 shrink-0 rounded-full ring-[1.5px] ring-fg-tertiary ring-inset" />,
                        color: "var(--color-fg-tertiary)",
                        formatOptions: DECIMAL_FORMAT,
                    },
                ]}
                available={availableFeatures.superspreading}
                unavailableNote={unavailableNote("superspreading")}
            />
        </div>
    );
};

interface FeatureSlider {
    /** The parameter the feature adds, shown as a slider under the toggle. */
    parameter: SimulationParam;
    sliderLabel: string;
    sliderSuffix: string;
    sliderKey: ReactNode;
    color: string;
    /** Slider value format (days by default). */
    formatOptions?: Intl.NumberFormatOptions;
    /** Writes the value instead (e.g. "Lifelong" at the end of a half-life). */
    formatValue?: (value: number) => string;
}

type FeatureControlProps = {
    simulation: SimulationSettings;
    /** A feature visitors switch (the latent period is always part of the model). */
    feature: Exclude<keyof ModelFeatures, "exposed">;
    label: string;
    info: ReactNode;
    /** False when the chosen disease has no published value for this feature. */
    available: boolean;
    unavailableNote: ReactNode;
    /** Its parameters' sliders, if any live here (the latent period sits with the other periods). */
    sliders?: FeatureSlider[];
};

/** A model feature's group: its switch (with why it's unavailable, if it is) and its parameters' rows while on. */
const FeatureControl = ({ simulation, feature, label, info, available, unavailableNote, sliders = [] }: FeatureControlProps) => {
    const help = useParameterHelp(simulation);
    const on = simulation.features[feature];
    const toggle = (
        <Toggle
            size="sm"
            aria-label={label}
            isSelected={on}
            isDisabled={!available}
            onChange={(enabled) => (feature === "superspreading" ? simulation.setSuperspreaders(enabled) : simulation.setFeature(feature, enabled))}
        />
    );
    return (
        // A group like the others: its title and (i), its switch at the end of the row, and its rows while it's on.
        <SliderGroup
            label={label}
            info={info}
            action={
                available ? (
                    toggle
                ) : (
                    // Why it's off, on the switch itself: a disabled control gets no hover or focus, so a focusable wrapper
                    // carries the tooltip (reference numbers as text: tooltips can't hold links).
                    <Tooltip title={label} description={<PlainCitations value>{unavailableNote}</PlainCitations>} placement="left">
                        <Focusable>
                            <span
                                role="button"
                                aria-disabled="true"
                                aria-label={label}
                                tabIndex={0}
                                className="inline-flex rounded-md outline-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2"
                            >
                                {toggle}
                            </span>
                        </Focusable>
                    </Tooltip>
                )
            }
        >
            {on &&
                sliders.map((slider) => (
                    <Slider
                        key={slider.parameter}
                        help={help(slider.parameter)}
                        layout="inline"
                        label={slider.sliderLabel}
                        labelSuffix={slider.sliderSuffix}
                        labelIcon={slider.sliderKey}
                        color={slider.color}
                        minValue={PARAMETERS[slider.parameter].min}
                        maxValue={PARAMETERS[slider.parameter].max}
                        step={PARAMETERS[slider.parameter].step}
                        formatOptions={slider.formatOptions ?? DAYS_FORMAT}
                        formatValue={slider.formatValue}
                        value={simulation.params[slider.parameter]}
                        onChange={(value) => simulation.setParam(slider.parameter, value)}
                    />
                ))}
        </SliderGroup>
    );
};
