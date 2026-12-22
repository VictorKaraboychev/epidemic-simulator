import type { ReactNode } from "react";
import { XClose } from "@untitledui/icons";
import { useFormatter, useTranslations } from "use-intl";
import { Disclosure } from "@/components/base/disclosure/disclosure";
import { Overline } from "@/components/base/heading/heading";
import { InfoTooltip } from "@/components/base/info-tooltip/info-tooltip";
import { Slider, SliderGroup } from "@/components/base/slider/slider";
import { InfectionTimeline } from "@/components/patterns/epidemic-simulator/infection-timeline";
import { useParameterHelp } from "@/components/patterns/epidemic-simulator/parameter-help";
import { compartmentColor } from "@/components/patterns/epidemic-simulator/sird-style";
import type { SimulationSettings } from "@/hooks/use-epidemic-simulation";
import { PARAMETERS, type SimulationParam } from "@/lib/epidemic/simulation-config";
import { cx } from "@/utils/cx";
import { DAYS_FORMAT, DECIMAL_FORMAT, PERCENT_FORMAT } from "@/utils/format/number";

const FORMATS = { percent: PERCENT_FORMAT, days: DAYS_FORMAT, count: undefined, decimal: DECIMAL_FORMAT };

/** The share who die, on a log scale from 0.001% (the smallest rate any group has is ≈ 0.005%) up. */
const IFR_LOG_SCALE = { min: 0.00001 };

/** Slider props from the parameter's definition: range, step and format, plus its current value and setter. */
const paramSlider = (simulation: SimulationSettings, key: SimulationParam, help: (key: SimulationParam) => ReactNode) => ({
    help: help(key),
    minValue: PARAMETERS[key].min,
    maxValue: PARAMETERS[key].max,
    step: PARAMETERS[key].step,
    formatOptions: FORMATS[PARAMETERS[key].format],
    // `params` holds the values in effect (a preset's transmission rate is solved for its R₀).
    value: simulation.params[key],
    onChange: (value: number) => simulation.setParam(key, value),
});

/** Row keys: each in its compartment's colour, as in the legend. */
const KEYS = {
    latent: <span aria-hidden="true" className="size-2 rounded-full ring-[1.5px] ring-sir-e ring-inset" />,
    recovers: <span aria-hidden="true" className="size-2 rounded-full bg-sir-r" />,
    dies: <XClose aria-hidden="true" className="size-3 text-sir-d" strokeWidth={3.5} />,
    fades: <span aria-hidden="true" className="size-2 rounded-full bg-linear-to-r from-sir-i to-transparent" />,
};

/**
 * The Parameters column. The full page (`advanced`) groups every setting the same way: a titled group (with an (i)
 * where it needs explaining) of one-line rows, each with its key, track and value: the periods, infectiousness,
 * fatality, then the model's optional parts (`beforeAdvanced`, each a group with its switch), then the settings presets
 * usually take care of under Advanced. The home card keeps its compact mix (no room for groups).
 */
export const ParameterControls = ({
    simulation,
    className,
    advanced = false,
    beforeAdvanced,
}: {
    simulation: SimulationSettings;
    className?: string;
    /** The full page's grouped layout (see above); the home card's when false. */
    advanced?: boolean;
    /** More groups (the model's optional parts) before Advanced, which ends the section. */
    beforeAdvanced?: ReactNode;
}) => {
    const t = useTranslations("simulator.controls");
    // What each slider does, and where a preset's value for it comes from.
    const help = useParameterHelp(simulation);
    const format = useFormatter();
    const tModel = useTranslations("simulator.model");
    const periodsLabel = t("periods");
    const periodsInfo = (description: ReactNode) => (
        <InfoTooltip label={t("periodsInfoLabel", { label: periodsLabel })} title={periodsLabel} description={description} />
    );
    const row = { layout: "inline" as const };
    const periods = (
        <>
            <Slider
                {...row}
                label={tModel("latentDays")}
                labelSuffix={tModel("latentDaysSuffix")}
                labelIcon={KEYS.latent}
                color={compartmentColor("e")}
                {...paramSlider(simulation, "latentDays", help)}
            />
            <Slider
                {...row}
                label={t("recovers")}
                labelSuffix={t("recoveryDays")}
                labelIcon={KEYS.recovers}
                color={compartmentColor("r")}
                {...paramSlider(simulation, "recoveryDays", help)}
            />
            <Slider
                {...row}
                label={t("dies")}
                labelSuffix={t("deathDays")}
                labelIcon={KEYS.dies}
                color={compartmentColor("d")}
                {...paramSlider(simulation, "deathDays", help)}
            />
        </>
    );

    if (advanced) {
        return (
            <div className={cx("flex flex-col gap-5", className)}>
                <Overline>{t("label")}</Overline>
                <SliderGroup label={periodsLabel} info={periodsInfo(t("periodsInfo"))}>
                    {periods}
                </SliderGroup>
                <SliderGroup label={t("infectiousness")}>
                    <Slider
                        {...row}
                        label={t("halfLife")}
                        labelSuffix={t("halfLifeSuffix")}
                        labelIcon={KEYS.fades}
                        color={compartmentColor("i")}
                        formatValue={(value) => (value >= PARAMETERS.infectiousnessHalfLife.max ? t("fadesFlat") : format.number(value, DAYS_FORMAT))}
                        {...paramSlider(simulation, "infectiousnessHalfLife", help)}
                    />
                </SliderGroup>
                <SliderGroup label={t("fatality")}>
                    {/* A log scale (0.001%–90%, 0 at the very left): published rates span four orders of magnitude. */}
                    <Slider
                        {...row}
                        label={t("fatalityShort")}
                        labelSuffix={t("ifr")}
                        labelIcon={KEYS.dies}
                        color={compartmentColor("d")}
                        logarithmic={IFR_LOG_SCALE}
                        {...paramSlider(simulation, "ifr", help)}
                    />
                </SliderGroup>
                {beforeAdvanced}
                <Disclosure label={t("advanced")}>
                    <div className="mt-3 flex flex-col gap-1">
                        <Slider {...row} label={t("betaShort")} labelSuffix={t("beta")} {...paramSlider(simulation, "beta", help)} />
                        <Slider {...row} label={t("contactsShort")} labelSuffix={t("contacts")} {...paramSlider(simulation, "contacts", help)} />
                        <Slider {...row} label={t("initialShort")} labelSuffix={t("initialCases")} {...paramSlider(simulation, "initialCases", help)} />
                    </div>
                </Disclosure>
            </div>
        );
    }

    return (
        <div className={cx("flex flex-col gap-3.5", className)}>
            <Overline>{t("label")}</Overline>
            <Slider label={t("beta")} {...paramSlider(simulation, "beta", help)} />
            {/* How long each stage lasts, in order: latent, then infectious, split by outcome; the timeline in the tooltip. */}
            <SliderGroup
                label={periodsLabel}
                info={periodsInfo(
                    <>
                        {t("periodsInfo")}
                        <InfectionTimeline simulation={simulation} inTooltip />
                    </>,
                )}
            >
                {periods}
            </SliderGroup>
            <Slider label={t("ifr")} color={compartmentColor("d")} logarithmic={IFR_LOG_SCALE} {...paramSlider(simulation, "ifr", help)} />
            <Slider label={t("contacts")} {...paramSlider(simulation, "contacts", help)} />
            <Slider label={t("initialCases")} {...paramSlider(simulation, "initialCases", help)} />
        </div>
    );
};
