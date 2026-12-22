import { useEffect, useMemo, useRef, useState } from "react";
import { ZoomOut } from "@untitledui/icons";
import type { SeirdModel } from "epidemic-engine/advanced";
import { useTranslations } from "use-intl";
import { Button } from "@/components/base/buttons/button";
import { Tooltip } from "@/components/base/tooltip/tooltip";
import type { NetworkRenderer } from "@/components/patterns/epidemic-simulator/network-renderer";
import { stylesFor } from "@/components/patterns/epidemic-simulator/sird-style";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import type { Frame, NetworkInfo } from "@/lib/epidemic/engine";

interface ContactNetworkProps {
    model: SeirdModel;
    network: NetworkInfo | null;
    frame: Frame | null;
    /** During setup, clicking a person toggles them as an initial infected. */
    editable: boolean;
    onToggleIndexCase: (node: number) => void;
    /** Scroll-wheel zoom and drag-to-pan (the full simulator; the home figure leaves the wheel to the page). */
    zoomable?: boolean;
    /** Milliseconds per simulated day, so colour changes keep up at fast speeds. */
    dayMs?: number;
}

/** Pixi is a large chunk: load it only when a network is shown. (Outside the component so the React Compiler can optimize it.) */
const loadRenderer = () => import("@/components/patterns/epidemic-simulator/network-renderer");

/**
 * The contact network, drawn with WebGL by `NetworkRenderer` (loaded on demand). This component only hands it data:
 * the network when it is rebuilt, and each day's compartments. Fills its parent.
 */
export const ContactNetwork = ({ model, network, frame, editable, onToggleIndexCase, zoomable = false, dayMs = Infinity }: ContactNetworkProps) => {
    const t = useTranslations("figure");
    const hostRef = useRef<HTMLDivElement>(null);
    const [renderer, setRenderer] = useState<NetworkRenderer | null>(null);
    const [failed, setFailed] = useState(false);
    const [zoom, setZoom] = useState(1);
    const reducedMotion = usePrefersReducedMotion();
    const label = t("initialInfected");
    // Explicitly memoized: a new array would make the renderer restyle everyone.
    const styles = useMemo(() => stylesFor(model), [model]);

    // Create once; the options are only the starting values (later changes go through the setters below).
    const initial = useRef({ styles, reducedMotion, label });
    useEffect(() => {
        let cancelled = false;
        let created: NetworkRenderer | null = null;
        loadRenderer()
            .then(({ NetworkRenderer }) => {
                // Unmounted while Pixi was loading (e.g. navigated away): nothing to draw into.
                const host = hostRef.current;
                return cancelled || !host ? null : NetworkRenderer.create(host, initial.current);
            })
            .then((instance) => {
                if (!instance) return;
                if (cancelled) instance.destroy();
                else setRenderer((created = instance));
            })
            .catch((error: unknown) => {
                console.error("Couldn't start the network view", error);
                if (!cancelled) setFailed(true);
            });
        return () => {
            cancelled = true;
            created?.destroy();
        };
    }, []);

    useEffect(() => renderer?.setStyles(styles), [renderer, styles]);
    useEffect(() => {
        if (network) renderer?.setNetwork(network);
    }, [renderer, network]);
    useEffect(() => {
        if (network && frame) renderer?.setFrame(frame);
    }, [renderer, network, frame]);
    useEffect(() => renderer?.setInteraction(editable, onToggleIndexCase), [renderer, editable, onToggleIndexCase]);
    useEffect(() => renderer?.setZoomable(zoomable, setZoom), [renderer, zoomable]);
    useEffect(() => renderer?.setLabel(label), [renderer, label]);
    useEffect(() => renderer?.setReducedMotion(reducedMotion), [renderer, reducedMotion]);
    useEffect(() => renderer?.setDayMs(dayMs), [renderer, dayMs]);

    return (
        <div ref={hostRef} data-ready={renderer && frame ? "true" : undefined} className="relative h-full w-full">
            {zoomable && zoom > 1 && (
                // Icon only, so it covers little of the network; the tooltip names it (double-click does the same).
                <Tooltip title={t("resetZoom")} description={t("resetZoomDescription")} placement="left">
                    <Button
                        size="sm"
                        color="secondary"
                        iconLeading={ZoomOut}
                        aria-label={t("resetZoom")}
                        className="absolute top-3 right-3 shadow-md"
                        onPress={() => renderer?.resetView()}
                    />
                </Tooltip>
            )}
            {failed && <p className="absolute inset-0 grid place-items-center font-mono text-xs text-quaternary">{t("unavailable")}</p>}
        </div>
    );
};
