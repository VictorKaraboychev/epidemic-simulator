/** Pure placement helpers for the contact network drawing. */
import {
    INDEX_LABEL_EDGE_MARGIN,
    INDEX_LABEL_FLIP_Y,
    INDEX_LABEL_OFFSET_ABOVE,
    INDEX_LABEL_OFFSET_BELOW,
} from "@/components/patterns/epidemic-simulator/constants";

/** Where an index-case label goes: above its person (below near the top edge), anchored to stay in the canvas. */
export const indexLabelPlacement = (node: { x: number; y: number; r: number }, canvasWidth: number): { y: number; anchor: "start" | "middle" | "end" } => ({
    y: node.y < INDEX_LABEL_FLIP_Y ? node.y + node.r + INDEX_LABEL_OFFSET_BELOW : node.y - node.r - INDEX_LABEL_OFFSET_ABOVE,
    anchor: node.x < INDEX_LABEL_EDGE_MARGIN ? "start" : node.x > canvasWidth - INDEX_LABEL_EDGE_MARGIN ? "end" : "middle",
});

/**
 * The camera over the fitted network: screen = fitted × k + (x, y). k = 1 with no offset shows the whole network;
 * zoomed in, the offset keeps the canvas covered (no panning past the network's edges).
 */
export interface View {
    k: number;
    x: number;
    y: number;
}

export const FULL_VIEW: View = { k: 1, x: 0, y: 0 };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Keeps the view within the network: k from 1 to `maxZoom`, and no blank space past an edge. */
export const clampView = ({ k, x, y }: View, width: number, height: number, maxZoom: number): View => {
    const zoom = clamp(k, 1, maxZoom);
    return { k: zoom, x: clamp(x, width * (1 - zoom), 0), y: clamp(y, height * (1 - zoom), 0) };
};

/** Zooms by `factor` about a screen point, which stays under the pointer. */
export const zoomAt = (view: View, factor: number, px: number, py: number, width: number, height: number, maxZoom: number): View => {
    const k = clamp(view.k * factor, 1, maxZoom);
    const ratio = k / view.k;
    return clampView({ k, x: px - (px - view.x) * ratio, y: py - (py - view.y) * ratio }, width, height, maxZoom);
};

/** Moves the view by a drag of (dx, dy) screen pixels. */
export const panBy = (view: View, dx: number, dy: number, width: number, height: number, maxZoom: number): View =>
    clampView({ k: view.k, x: view.x + dx, y: view.y + dy }, width, height, maxZoom);
