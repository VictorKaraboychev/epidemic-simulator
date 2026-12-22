import { Pathogen } from "epidemic-engine/advanced";
import { describe, expect, it } from "vitest";
import { INDEX_LABEL_EDGE_MARGIN, INDEX_LABEL_FLIP_Y } from "@/components/patterns/epidemic-simulator/constants";
import { FULL_VIEW, clampView, indexLabelPlacement, panBy, zoomAt } from "@/components/patterns/epidemic-simulator/network-geometry";
import { presetNote } from "@/components/patterns/epidemic-simulator/preset-note";

describe("presetNote", () => {
    it("flags a preset this network can't reach, otherwise picks the caveat that fits", () => {
        const measles = Pathogen.get("measles");
        expect(presetNote(measles, measles.values.r0.value * 0.5)).toEqual({ key: "capped", capped: true });
        expect(presetNote(measles, measles.values.r0.value).key).toBe("sourcesHint");
        expect(presetNote(Pathogen.get("ebola"), 99).key).toBe("sourcesHint");
        expect(presetNote(null, 1).key).toBe("customSummary");
    });
});

describe("indexLabelPlacement", () => {
    const node = { x: 500, y: 100, r: 4 };

    it("puts the label above its person, or below near the top edge", () => {
        expect(indexLabelPlacement(node, 1000).y).toBeLessThan(node.y);
        expect(indexLabelPlacement({ ...node, y: INDEX_LABEL_FLIP_Y - 1 }, 1000).y).toBeGreaterThan(INDEX_LABEL_FLIP_Y - 1);
    });

    it("anchors the label to the near side close to an edge", () => {
        expect(indexLabelPlacement(node, 1000).anchor).toBe("middle");
        expect(indexLabelPlacement({ ...node, x: INDEX_LABEL_EDGE_MARGIN - 1 }, 1000).anchor).toBe("start");
        expect(indexLabelPlacement({ ...node, x: 1000 - INDEX_LABEL_EDGE_MARGIN + 1 }, 1000).anchor).toBe("end");
    });
});

describe("network view (zoom and pan)", () => {
    const [W, H, MAX] = [800, 400, 10];

    it("zooms about the pointer, keeping the point under it fixed", () => {
        const view = zoomAt(FULL_VIEW, 2, 200, 100, W, H, MAX);
        expect(view).toEqual({ k: 2, x: -200, y: -100 });
        // The fitted point (200, 100) is still drawn at (200, 100).
        expect(200 * view.k + view.x).toBe(200);
        expect(100 * view.k + view.y).toBe(100);
    });

    it("stays between the whole network and the maximum zoom", () => {
        expect(zoomAt(FULL_VIEW, 0.5, 400, 200, W, H, MAX)).toEqual(FULL_VIEW);
        expect(zoomAt(FULL_VIEW, 100, 400, 200, W, H, MAX).k).toBe(MAX);
    });

    it("never pans past the network's edges", () => {
        const view = zoomAt(FULL_VIEW, 2, 0, 0, W, H, MAX);
        expect(panBy(view, 500, 500, W, H, MAX)).toEqual({ k: 2, x: 0, y: 0 });
        expect(panBy(view, -5000, -5000, W, H, MAX)).toEqual({ k: 2, x: -W, y: -H });
        // A smaller canvas pulls an offset view back within the network.
        expect(clampView({ k: 2, x: -W, y: -H }, W / 2, H / 2, MAX)).toEqual({ k: 2, x: -W / 2, y: -H / 2 });
    });
});
