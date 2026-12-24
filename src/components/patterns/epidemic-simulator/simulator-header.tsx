import { useState } from "react";
import { Check, Share07 } from "@untitledui/icons";
import { useFormatter, useTranslations } from "use-intl";
import { Button } from "@/components/base/buttons/button";
import { Heading, Overline } from "@/components/base/heading/heading";
import { InfoTooltip } from "@/components/base/info-tooltip/info-tooltip";
import { Tooltip } from "@/components/base/tooltip/tooltip";
import { DEATH_SHARE_SIZER } from "@/components/patterns/epidemic-simulator/constants";
import type { EpidemicSimulation } from "@/hooks/use-epidemic-simulation";
import { useShareLink } from "@/hooks/use-share-link";
import { PERCENT_FORMAT, REPRODUCTION_FORMAT } from "@/utils/format/number";

/** The simulator's id for `aria-labelledby`. */
export const SIMULATOR_TITLE_ID = "simulator-title";

/** A readout: its label above the value on phones, beside it from `sm`. */
const READOUT = "flex flex-col gap-1.5 sm:flex-row sm:items-baseline sm:gap-2";

interface SimulatorHeaderProps {
    simulation: EpidemicSimulation;
    /** The page's main heading on the full simulator; a section heading in the home card. */
    titleAs?: "h1" | "h2";
    title?: string;
    /** A link to the current setup. */
    shareUrl: () => string;
}

/** Compact header: title with its explanation in a tooltip, live readouts and the share button on the right. */
export const SimulatorHeader = ({ simulation, shareUrl, titleAs = "h2", title }: SimulatorHeaderProps) => {
    const t = useTranslations("simulator");
    const format = useFormatter();
    const { frame, r0, re, deaths, deathShare } = simulation;

    return (
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <div className="flex items-center gap-1.5">
                <Heading id={SIMULATOR_TITLE_ID} size="title" as={titleAs}>
                    {title ?? t("title")}
                </Heading>
                <InfoTooltip label={t("infoLabel")} title={t("title")} description={t("description")} />
            </div>
            <div className="flex w-full flex-wrap items-center gap-x-6 gap-y-3 sm:w-auto">
                {/* On phones each label sits above its value, so the four fit the narrowest screens. */}
                <dl className="flex w-full flex-wrap justify-between gap-x-3 gap-y-2 sm:w-auto sm:items-baseline sm:gap-x-6 sm:text-right">
                    <div className={READOUT}>
                        <dt>
                            <Overline>{t("dayLabel")}</Overline>
                        </dt>
                        <dd className="min-w-[3ch] font-mono text-xl leading-none text-primary tabular-nums">{frame?.day ?? 0}</dd>
                    </div>
                    <div className={READOUT}>
                        <dt>
                            <Overline title={t("r0Description")}>{t("r0Label")}</Overline>
                        </dt>
                        {/* Four characters covers every two-significant-figure R₀: "0.13", "2.8", "13". */}
                        <dd className="min-w-[4ch] font-mono text-xl leading-none text-primary tabular-nums">{format.number(r0, REPRODUCTION_FORMAT)}</dd>
                    </div>
                    <div className={READOUT}>
                        <dt>
                            <Overline title={t("reDescription")}>{t("reLabel")}</Overline>
                        </dt>
                        <dd className="min-w-[4ch] font-mono text-xl leading-none text-primary tabular-nums">{format.number(re, REPRODUCTION_FORMAT)}</dd>
                    </div>
                    <div className={READOUT}>
                        <dt>
                            <Overline>{t("deathsLabel")}</Overline>
                        </dt>
                        {/* Deaths as a share of everyone ever infected, in brackets beside the count; an invisible sizer reserves its width. */}
                        <dd className="flex items-baseline gap-1.5 font-mono tabular-nums">
                            <span className="min-w-[3ch] text-xl leading-none text-primary">{format.number(deaths)}</span>
                            <span className="grid justify-items-start text-xs text-quaternary">
                                <span aria-hidden="true" className="invisible col-start-1 row-start-1 whitespace-nowrap">
                                    {DEATH_SHARE_SIZER}
                                </span>
                                <span className="col-start-1 row-start-1 whitespace-nowrap">
                                    ({format.number(deathShare, PERCENT_FORMAT)})<span className="sr-only"> {t("deathShareLabel")}</span>
                                </span>
                            </span>
                        </dd>
                    </div>
                </dl>
                <ShareButton shareUrl={shareUrl} />
            </div>
        </div>
    );
};

/** Share sits in the header so it's easy to find. After copying, the tooltip stays open with "Link copied". */
const ShareButton = ({ shareUrl }: { shareUrl: () => string }) => {
    const t = useTranslations("simulator");
    const { share, copied } = useShareLink();
    const [hovered, setHovered] = useState(false);

    return (
        <>
            <Tooltip title={copied ? t("actions.shareCopied") : t("actions.shareHint")} placement="top" isOpen={hovered || copied} onOpenChange={setHovered}>
                <Button size="sm" color="secondary" iconLeading={copied ? Check : Share07} onClick={() => share(shareUrl(), t("title"))}>
                    {t("actions.share")}
                </Button>
            </Tooltip>
            <span role="status" className="sr-only">
                {copied ? t("actions.shareCopied") : ""}
            </span>
        </>
    );
};
