import { useEffect, useRef } from "react";
import { Loading02 } from "@untitledui/icons";
import { useFormatter, useTranslations } from "use-intl";
import { Button } from "@/components/base/buttons/button";
import { Overline } from "@/components/base/heading/heading";
import { InfoTooltip } from "@/components/base/info-tooltip/info-tooltip";
import { RunControls } from "@/components/patterns/epidemic-simulator/chart-panel";
import { ContactNetwork } from "@/components/patterns/epidemic-simulator/contact-network";
import { InfectionTimeline } from "@/components/patterns/epidemic-simulator/infection-timeline";
import { ModelControls } from "@/components/patterns/epidemic-simulator/model-controls";
import { NetworkLegend } from "@/components/patterns/epidemic-simulator/network-legend";
import { OutbreakPanel } from "@/components/patterns/epidemic-simulator/outbreak-panel";
import { ParameterControls } from "@/components/patterns/epidemic-simulator/parameter-controls";
import { PopulationPicker } from "@/components/patterns/epidemic-simulator/population-picker";
import { PopulationSize } from "@/components/patterns/epidemic-simulator/population-size";
import { PresetPicker } from "@/components/patterns/epidemic-simulator/preset-picker";
import { SimulatorHeader } from "@/components/patterns/epidemic-simulator/simulator-header";
import { SourceList } from "@/components/patterns/epidemic-simulator/sources";
import { useDelayedFlag } from "@/hooks/use-delayed-flag";
import { useElementSize } from "@/hooks/use-element-size";
import { useEpidemicSimulation } from "@/hooks/use-epidemic-simulation";
import { useIsVisible } from "@/hooks/use-is-visible";
import { useMediaQuery } from "@/hooks/use-media-query";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { useSimulationUrl } from "@/hooks/use-simulation-url";
import { useSpaceKey } from "@/hooks/use-space-key";
import { layoutForAspect } from "@/lib/epidemic/simulation-config";

/** Chart height (pixels). */
const CHART_HEIGHT = 180;
/** The canvas size to assume before it is measured; only its shape matters (it picks the network layout). */
const INITIAL_CANVAS = { width: 1200, height: 700 };

/** The network and the settings are side by side (Tailwind's `lg`). */
const SIDE_BY_SIDE = "(min-width: 64rem)";

/** A panel on the page: the surface colour, rounded, with a hairline ring. */
const PANEL = "rounded-2xl bg-surface ring-1 ring-secondary";
/** The "Building a network…" status waits this long (milliseconds), so quick builds don't flash it. */
const BUILDING_DELAY_MS = 1000;

/**
 * The simulator: a large network (up to a million people), the epidemic curve and run controls on the left, and every
 * setting in a scrolling side panel: the parameters, population size, waning immunity, vaccination, superspreading,
 * playback speed and the pathogen presets with their sources.
 */
export const SimulatorPage = () => {
    const t = useTranslations("page");
    const format = useFormatter();
    const rootRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLDivElement>(null);
    const sourcesRef = useRef<HTMLDetailsElement>(null);
    const timelineRef = useRef<HTMLElement>(null);
    const wide = useMediaQuery(SIDE_BY_SIDE);

    const canvas = useElementSize(canvasRef, INITIAL_CANVAS);
    const url = useSimulationUrl();
    const simulation = useEpidemicSimulation({
        layout: layoutForAspect(canvas.width, canvas.height),
        visible: useIsVisible(rootRef),
        startPaused: usePrefersReducedMotion() || url.fromUrl,
        initialSetup: url.initialSetup,
    });
    // Space plays and pauses (as the Play button, when it's enabled), unless focus is on a control that uses Space.
    useSpaceKey(() => (simulation.playing || simulation.canPlay) && simulation.togglePlay());
    // Only for builds that take a while: a quick one would just flash it.
    const showBuilding = useDelayedFlag(!simulation.frame && !simulation.failed, BUILDING_DELAY_MS);

    // Settings go into the URL once the visitor uses the simulator (or arrived with settings), never on a plain visit.
    const { persist, fromUrl } = url;
    const { setup, interacted } = simulation;
    useEffect(() => {
        if (interacted || fromUrl) persist(setup);
    }, [persist, setup, interacted, fromUrl]);

    const openSources = () => {
        if (sourcesRef.current) sourcesRef.current.open = true;
    };

    // Below `lg` the page scrolls; from `lg` it fills the layout's viewport-high main and only the side panel scrolls.
    return (
        <div ref={rootRef} className="flex flex-col gap-4 p-4 md:p-6 lg:h-full lg:flex-row">
            <section className="flex min-h-0 min-w-0 flex-1 flex-col gap-3" aria-label={t("title")}>
                <SimulatorHeader simulation={simulation} shareUrl={() => url.shareUrl(setup)} />

                <div ref={canvasRef} className={`relative h-[60vh] min-h-72 overflow-hidden lg:h-auto lg:flex-1 ${PANEL}`}>
                    <ContactNetwork
                        model={simulation.model}
                        network={simulation.network}
                        frame={simulation.frame}
                        editable={simulation.editable}
                        onToggleIndexCase={simulation.toggleIndexCase}
                        dayMs={simulation.dayMs}
                    />
                    {simulation.failed && (
                        <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-surface/90">
                            <p className="text-sm text-secondary">{t("failed")}</p>
                            <Button size="sm" color="secondary" onClick={simulation.retry}>
                                {t("retry")}
                            </Button>
                        </div>
                    )}
                    {showBuilding && (
                        // A pill on the page's surface, so it reads over a dense network still on screen.
                        <div className="pointer-events-none absolute inset-0 grid place-items-center">
                            <p
                                role="status"
                                className="inline-flex items-center gap-2 rounded-full bg-surface/95 px-3.5 py-2 font-mono text-xs text-secondary shadow-md ring-1 ring-secondary backdrop-blur-sm"
                            >
                                <Loading02 aria-hidden="true" className="size-4 animate-spin text-fg-quaternary motion-reduce:animate-none" />
                                {t("building", { people: format.number(setup.people) })}
                            </p>
                        </div>
                    )}
                </div>
                {/* The network's key, and how many people it has (each size builds a new network). */}
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                    <NetworkLegend model={simulation.model} superspreaders={setup.superspreaders} className="min-w-0 flex-1 pt-0.5" />
                    <PopulationSize simulation={simulation.settings} className="shrink-0" />
                </div>

                <div className={`p-4 ${PANEL}`}>
                    <OutbreakPanel simulation={simulation} height={CHART_HEIGHT} />
                    <RunControls simulation={simulation} className="mt-3 border-t border-secondary pt-3" />
                </div>
            </section>

            {/* Relative: absolutely positioned descendants (screen-reader text) stay inside the scrolling panel instead of
                    stretching the window. */}
            <div className="flex w-full shrink-0 flex-col gap-4 lg:min-h-0 lg:w-[23rem]">
                {/* An infection's course from exposure, in its own card above the settings that shape it. */}
                <section ref={timelineRef} aria-labelledby="timeline-title" className={`p-4 ${PANEL}`}>
                    <div className="mb-2.5 flex items-center gap-1">
                        <Overline id="timeline-title">{t("timelineTitle")}</Overline>
                        <InfoTooltip
                            label={t("timelineInfoLabel")}
                            title={t("timelineTitle")}
                            description={t("timelineInfo")}
                            placement={wide ? "left" : "top"}
                            anchorRef={timelineRef}
                        />
                    </div>
                    <InfectionTimeline simulation={simulation.settings} />
                </section>
                {/* A panel only beside the network, where it scrolls: stacked below it, the card would just take up width. */}
                <aside className="relative flex w-full flex-col gap-6 pt-2 lg:min-h-0 lg:flex-1 lg:scrollbar-thin lg:overflow-y-auto lg:rounded-2xl lg:bg-surface lg:p-5 lg:ring-1 lg:ring-secondary">
                    {/* One section: the parameters, the model's optional parts (waning, vaccination, superspreading), then Advanced. */}
                    <ParameterControls
                        simulation={simulation.settings}
                        beforeAdvanced={<ModelControls simulation={simulation.settings} onOpenSources={openSources} className="mt-1" />}
                    />
                    <PopulationPicker simulation={simulation.settings} onOpenSources={openSources} className="border-t border-secondary pt-5" />
                    {/* Presets and their sources last: each slider's tooltip already gives its value's source. */}
                    <PresetPicker simulation={simulation.settings} className="border-t border-secondary pt-5" />
                    <SourceList ref={sourcesRef} />
                </aside>
            </div>
        </div>
    );
};
