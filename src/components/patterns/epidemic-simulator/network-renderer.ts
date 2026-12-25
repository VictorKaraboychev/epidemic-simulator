/**
 * WebGL drawing of the contact network with PixiJS, built to scale to a million people:
 *
 * - People are one point mesh (`network-shaders.ts`): a position, radius, colour and look (size, shape) per person in
 *   typed arrays, each point shaded as a dot, ring or cross by the GPU. A day's changes edit those arrays and upload
 *   the changed range.
 * - Contact links are one line mesh indexing the same positions. Transmissions are instanced lines (ends and colour
 *   each), in order of infection, so new ones upload as a short range. A transmission wears the infection's
 *   colour while the person it infected is still infected and turns grey after, so the live outbreak stands out.
 * - Each frame touches only the people the engine lists as changed since the frame drawn last (a pass over everyone
 *   only when frames were skipped), and the counting over everyone (superspreaders, the top-20% share) happens in the
 *   engine's worker.
 * - Frames render on demand (no 60 fps ticker): once per simulated day, plus while a colour/size transition runs.
 * - Hit testing uses a spatial grid, so finding the person under the pointer is O(nearby people).
 * - Zoom and pan move one container (a camera transform on the GPU) and set one uniform for the marks' size: nothing
 *   per person.
 * - Simpler when zoomed out on large networks: marks too small to tell apart are plain dots whose shading carries
 *   their area (so a crowd reads as density), links fade as they crowd together, transitions are skipped, only the
 *   transmissions to people still infected are drawn, and only the biggest superspreaders get halos.
 *
 * The network lives in world units; the view stretches it to fill the canvas (dots and lines keep their size), so
 * resizing never rebuilds it. The scroll wheel zooms about the pointer and dragging pans; double-click shows the whole
 * network again. Compartment looks come from the model (`CompartmentStyle`) and colours from the app's CSS tokens,
 * following the light/dark theme. Loaded lazily (Pixi is a large chunk).
 */
import { SUPERSPREADER_MIN_INFECTED, SpatialGrid } from "epidemic-engine/advanced";
import { Application, Container, Geometry, Graphics, Mesh, type Shader, Text } from "pixi.js";
import {
    DRAG_THRESHOLD,
    HIT_RADIUS,
    HOVER_SCALE,
    INDEX_LABEL_FONT_SIZE,
    INDEX_LABEL_HALO,
    INDEX_RING_GAP,
    INDEX_RING_SCALE,
    INDEX_RING_STROKE,
    MAX_DOT_ZOOM,
    MAX_LABELLED_INDEX_CASES,
    MAX_VIEW_ZOOM,
    MAX_ZOOMED_DOT_ZOOM,
    MIN_DOT_ZOOM,
    MIN_ZOOMED_SPACING,
    SUPERSPREADER_HALO_GROWTH,
    SUPERSPREADER_HALO_MAX_SCALE,
    SUPERSPREADER_HALO_OPACITY,
    SUPERSPREADER_HALO_SCALE,
    SUPERSPREADER_HALO_STROKE,
    TRANSITION_MS,
    WHEEL_ZOOM_SPEED,
} from "@/components/patterns/epidemic-simulator/constants";
import { FULL_VIEW, type View, clampView, indexLabelPlacement, panBy, zoomAt } from "@/components/patterns/epidemic-simulator/network-geometry";
import { type NetworkPalette, readPalette } from "@/components/patterns/epidemic-simulator/network-palette";
import {
    EditableBuffer,
    LOOK,
    LOOK_BYTES,
    LOOK_SCALE_STEPS,
    SHAPE,
    TRANSMISSION_KIND,
    linksShader,
    pointsShader,
    transmissionShader,
} from "@/components/patterns/epidemic-simulator/network-shaders";
import type { CompartmentStyle } from "@/components/patterns/epidemic-simulator/sird-style";
import { NODE_RADIUS } from "@/lib/epidemic/catalog";
import type { NetworkInfo } from "@/lib/epidemic/engine";

/** What changes from day to day. */
export interface NetworkFrame {
    states: Uint8Array;
    infectedBy: Int32Array;
    indexCases: number[];
    /** Susceptibility (0–255) of people whose immunity is waning; they fade towards the susceptible colour. */
    shade: Uint8Array;
    /** This frame's number, the frame `changed` is relative to, and who changed since (see the engine's `Frame`). */
    id: number;
    basedOn: number;
    changed: Int32Array;
    /** The biggest superspreaders as pairs (person, people infected), counted by the engine. */
    superspreaders: Int32Array;
}

/** Waning shades are redrawn in steps of 1/16, so a slowly fading crowd isn't restyled every day. */
const SHADE_STEP = 16;

/** Test and automation hook: where a person is on screen, relative to the network's host element. */
export interface NetworkHost extends HTMLElement {
    pointOf?: (index: number) => { x: number; y: number } | null;
}

/** Marks a person as not yet drawn, so the first frame (or a new palette) restyles everyone. */
const NOT_SHOWN = 255;

const easeOut = (t: number) => 1 - (1 - t) ** 3;
/**
 * Infections along distant contacts are drawn this faint (long lines across the canvas would bury local spread), and
 * fainter in proportion once there are more than `DISTANT_TRANSMISSIONS_SHOWN` of them (a million-person outbreak has
 * a hundred thousand, which would wash over everything at any zoom).
 */
const DISTANT_TRANSMISSION_ALPHA = 0.15;
const DISTANT_TRANSMISSIONS_SHOWN = 300;
/** Dots smaller than this share of their roomy size were shrunk to fit a crowd (see `buildSimulationNetwork`). */
const MIN_CROWDED_RADIUS_SHARE = 0.6;
/** Shorter transitions than this aren't worth animating: people change colour at once. */
const MIN_TRANSITION_MS = 40;
/**
 * Larger networks (crowds) are drawn more simply, where the detail would cost frames and show nothing: people change
 * colour at once, and only the transmissions to people still infected are drawn (settled ones are grey lines along
 * grey contact links; a long outbreak has a million of them).
 */
const MAX_DETAILED_PEOPLE = 20000;
/**
 * Links are drawn in full while people are at least this far apart on screen (pixels), and fade as they crowd closer
 * (a solid grey would hide the outbreak), down to `MIN_LINK_ALPHA`; below `HIDDEN_LINK_SPACING` they're left out.
 */
const FULL_LINK_SPACING = 8;
const MIN_LINK_ALPHA = 0.2;
const HIDDEN_LINK_SPACING = 1;

const channels = (color: number) => [(color >> 16) & 255, (color >> 8) & 255, color & 255];
const mix = (from: number, to: number, t: number) => {
    const [a, b] = [channels(from), channels(to)];
    return (Math.round(a[0] + (b[0] - a[0]) * t) << 16) | (Math.round(a[1] + (b[1] - a[1]) * t) << 8) | Math.round(a[2] + (b[2] - a[2]) * t);
};
/** Writes 0xRRGGBB and an alpha (0–1) as RGBA bytes at `at`. */
const writeColor = (bytes: Uint8Array, at: number, color: number, alpha: number) => {
    bytes[at] = (color >> 16) & 255;
    bytes[at + 1] = (color >> 8) & 255;
    bytes[at + 2] = color & 255;
    bytes[at + 3] = Math.round(Math.min(1, Math.max(0, alpha)) * 255);
};

/**
 * The GPU side of one network: per person a position, radius, colour and look, shared by the people and the links
 * (indexing positions); per transmission (in order of first infection) its ends and colour.
 */
interface Meshes {
    positions: EditableBuffer<Float32Array>;
    colors: EditableBuffer<Uint8Array>;
    looks: EditableBuffer<Uint8Array>;
    transmissionEnds: EditableBuffer<Float32Array>;
    transmissionColors: EditableBuffer<Uint8Array>;
    people: Mesh<Geometry, Shader>;
    links: Mesh<Geometry, Shader>;
    transmissions: Mesh<Geometry, Shader>;
}

export class NetworkRenderer {
    private readonly app = new Application();
    /** Everything placed in the network: positioned once per fit, then moved and scaled as one by the view. */
    private readonly world = new Container();
    /**
     * The static contact links, in their own layer so they can be drawn once into a texture at the whole-network view
     * (a large network has millions); zoomed in they are drawn live so they stay sharp.
     */
    private readonly linkLayer = new Container();
    private readonly halos = new Graphics();
    private readonly rings = new Graphics();
    /** Text stays in screen space, so it never scales. */
    private readonly labels = new Container();
    /** The palette the labels were last styled with (restyling text is slow, so only on change). */
    private labelPalette: NetworkPalette | null = null;
    private readonly points = pointsShader();
    private readonly lines = linksShader();
    private readonly transmissionLines = transmissionShader();
    private meshes: Meshes | null = null;

    private palette!: NetworkPalette;
    private network: NetworkInfo | null = null;
    /** Too many people to draw in full detail (see `MAX_DETAILED_PEOPLE`). */
    private crowd = false;
    private frame: NetworkFrame | null = null;
    private grid: SpatialGrid | null = null;
    /** Each person's distant contacts (`distantList[distantStart[i]]`…), to draw infections along them faint. */
    private distantStart = new Int32Array(1);
    private distantList = new Int32Array(0);
    /** How many infections drawn came along a distant contact. */
    private distantInfections = 0;
    /**
     * Each person's transmission slot (-1: none), handed out in order so a day's new ones upload as one short range, and
     * who each slot is for. In a crowd, people give theirs up once they're no longer infected.
     */
    private transmissionSlot = new Int32Array(0);
    private slotPerson = new Int32Array(0);
    private transmissionSlots = 0;
    /** Who was infected along a distant contact (as drawn). */
    private distantInfection = new Uint8Array(0);
    /** The engine frame drawn last, so the next one's change list can be used instead of a pass over everyone. */
    private frameId = -1;
    /** How far the view can zoom in, and the most the marks can grow, for this network on this canvas. */
    private maxZoom = MAX_VIEW_ZOOM;
    private maxDotZoom = MAX_ZOOMED_DOT_ZOOM;
    /** How much the network's dots were shrunk to fit the crowd, beyond the usual (1: not at all). */
    private crowding = 1;

    // World → screen: positions stretch to fill the canvas ("fitted"), then the view (zoom and pan) applies as the world
    // container's transform. Marks are sized in screen pixels by `zoom` (a uniform: no per-person work).
    private scaleX = 1;
    private scaleY = 1;
    private zoom = 1;
    private view: View = FULL_VIEW;
    /** The view scale the marks and overlays are currently sized for (0: resize them on the next view update). */
    private markScale = 0;
    /** The view changed: reposition everything before the next frame (wheel events come faster than frames). */
    private viewChanged = false;
    private onViewChange: (zoom: number) => void = () => {};
    /** A press that may become a drag: where it started, the view then, and whether it has moved far enough to pan. */
    private press: { x: number; y: number; view: View; panning: boolean } | null = null;
    /** The click that ends a drag isn't a pick. */
    private suppressClick = false;

    /** What is drawn now, per person: compartment and who infected them. Days are diffed against these. */
    private shown = new Uint8Array(0);
    private shownParent = new Int32Array(0);
    private shownShade = new Uint8Array(0);

    // Per-person transition: colour, size and opacity animate from `from*` to `to*` starting at `start`.
    private currentColor = new Uint32Array(0);
    private fromColor = new Uint32Array(0);
    private toColor = new Uint32Array(0);
    private currentScale = new Float32Array(0);
    private fromScale = new Float32Array(0);
    private toScale = new Float32Array(0);
    private currentAlpha = new Float32Array(0);
    private fromAlpha = new Float32Array(0);
    private toAlpha = new Float32Array(0);
    private start = new Float64Array(0);
    private readonly animating = new Set<number>();
    private frameRequest = 0;

    private editable = false;
    private hovered = -1;
    private onPick: (node: number) => void = () => {};
    private label = "";
    private reducedMotion = false;
    /** How long colour and size changes take: shorter at fast speeds, so they keep up with the days. */
    private transitionMs = TRANSITION_MS;
    private readonly cleanups: (() => void)[] = [];

    private constructor(
        private readonly host: NetworkHost,
        private styles: CompartmentStyle[],
    ) {}

    private readonly pointOf = (index: number) => {
        const network = this.network;
        if (!network || index >= network.count) return null;
        return { x: network.x[index] * this.scaleX * this.view.k + this.view.x, y: network.y[index] * this.scaleY * this.view.k + this.view.y };
    };

    static async create(host: HTMLElement, options: { styles: CompartmentStyle[]; reducedMotion: boolean; label: string }) {
        const renderer = new NetworkRenderer(host, options.styles);
        renderer.reducedMotion = options.reducedMotion;
        renderer.label = options.label;
        await renderer.init();
        return renderer;
    }

    private async init() {
        await this.app.init({
            backgroundAlpha: 0,
            antialias: true,
            autoDensity: true,
            resolution: window.devicePixelRatio || 1,
            autoStart: false,
            // The marks are drawn by WebGL programs. A list allows nothing else: any other renderer would draw a blank.
            preference: ["webgl"],
            width: this.host.clientWidth || 1,
            height: this.host.clientHeight || 1,
        });
        const canvas = this.app.canvas;
        canvas.style.display = "block";
        canvas.style.width = "100%";
        canvas.style.height = "100%";
        canvas.setAttribute("aria-hidden", "true");
        this.host.appendChild(canvas);

        this.app.stage.eventMode = "none";
        this.app.stage.addChild(this.world, this.labels);
        this.points.uniforms.uniforms.uPixelRatio = this.app.renderer.resolution;
        this.points.uniforms.update();
        this.palette = readPalette(this.host, this.styles);

        const resize = new ResizeObserver(() => this.fit());
        resize.observe(this.host);
        // The theme is a class on <html>: re-read the colours when it changes.
        const theme = new MutationObserver(() => this.setPalette(readPalette(this.host, this.styles)));
        theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

        const onMove = (event: PointerEvent) => {
            if (this.drag(event)) return;
            this.setHovered(this.editable ? this.personAt(event) : -1);
        };
        const onLeave = () => this.setHovered(-1);
        const onClick = (event: MouseEvent) => {
            if (this.suppressClick) {
                this.suppressClick = false;
                return;
            }
            const person = this.editable ? this.personAt(event) : -1;
            if (person >= 0) this.onPick(person);
        };
        const onWheel = (event: WheelEvent) => {
            if (!this.network) return;
            // Zoom the network, not the page (a trackpad pinch arrives as a wheel event with ctrlKey).
            event.preventDefault();
            const rect = canvas.getBoundingClientRect();
            const delta = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * 16 : event.deltaY;
            const { width, height } = this.app.screen;
            this.setView(
                zoomAt(this.view, Math.exp(-delta * WHEEL_ZOOM_SPEED), event.clientX - rect.left, event.clientY - rect.top, width, height, this.maxZoom),
            );
        };
        const onDown = (event: PointerEvent) => {
            if (this.view.k <= 1 || event.button !== 0) return;
            this.press = { x: event.clientX, y: event.clientY, view: this.view, panning: false };
            canvas.setPointerCapture(event.pointerId);
        };
        const onUp = (event: PointerEvent) => {
            if (!this.press) return;
            if (this.press.panning) {
                this.suppressClick = true;
                canvas.style.cursor = "";
            }
            this.press = null;
            if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
        };
        const onDoubleClick = () => this.resetView();
        canvas.addEventListener("pointermove", onMove);
        canvas.addEventListener("pointerleave", onLeave);
        canvas.addEventListener("pointerdown", onDown);
        canvas.addEventListener("pointerup", onUp);
        canvas.addEventListener("pointercancel", onUp);
        canvas.addEventListener("click", onClick);
        canvas.addEventListener("dblclick", onDoubleClick);
        canvas.addEventListener("wheel", onWheel, { passive: false });
        this.cleanups.push(
            () => resize.disconnect(),
            () => theme.disconnect(),
            () => canvas.removeEventListener("pointermove", onMove),
            () => canvas.removeEventListener("pointerleave", onLeave),
            () => canvas.removeEventListener("pointerdown", onDown),
            () => canvas.removeEventListener("pointerup", onUp),
            () => canvas.removeEventListener("pointercancel", onUp),
            () => canvas.removeEventListener("click", onClick),
            () => canvas.removeEventListener("dblclick", onDoubleClick),
            () => canvas.removeEventListener("wheel", onWheel),
        );
    }

    destroy() {
        cancelAnimationFrame(this.frameRequest);
        this.cleanups.forEach((cleanup) => cleanup());
        // Only remove our own hook: in development React mounts twice, and a discarded renderer can finish last.
        if (this.host.pointOf === this.pointOf) delete this.host.pointOf;
        this.destroyMeshes();
        this.points.shader.destroy();
        this.lines.shader.destroy();
        this.transmissionLines.shader.destroy();
        this.app.destroy({ removeView: true }, { children: true });
    }

    private destroyMeshes() {
        const meshes = this.meshes;
        if (!meshes) return;
        if (this.linkLayer.isCachedAsTexture) this.linkLayer.cacheAsTexture(false);
        for (const mesh of [meshes.people, meshes.links, meshes.transmissions]) {
            mesh.removeFromParent();
            mesh.geometry.destroy(true);
            mesh.destroy();
        }
        this.meshes = null;
    }

    /* ─── Inputs ─── */

    /** A new network: rebuild the meshes, the hit-test grid and the per-person state. */
    setNetwork(network: NetworkInfo) {
        if (network === this.network) return;
        this.network = network;
        this.frame = null;
        const count = network.count;
        this.crowd = count > MAX_DETAILED_PEOPLE;
        this.grid = new SpatialGrid(network.x, network.y, HIT_RADIUS * 2, count);
        this.hovered = -1;
        this.animating.clear();
        this.indexDistant(network);
        this.distantInfections = 0;
        this.transmissionSlot = new Int32Array(count).fill(-1);
        this.slotPerson = new Int32Array(count);
        this.transmissionSlots = 0;
        this.distantInfection = new Uint8Array(count);
        this.frameId = -1;
        let largest = 0;
        for (let i = 0; i < count; i++) if (network.r[i] > largest) largest = network.r[i];
        // Dots never exceed `MAX_ZOOMED_DOT_ZOOM` times the roomy size, however small they were drawn to fit.
        this.maxDotZoom = largest > 0 ? (MAX_ZOOMED_DOT_ZOOM * NODE_RADIUS.max) / largest : MAX_ZOOMED_DOT_ZOOM;
        this.crowding = largest > 0 ? Math.max(1, (MIN_CROWDED_RADIUS_SHARE * NODE_RADIUS.max) / largest) : 1;

        this.destroyMeshes();
        const positions = new EditableBuffer(new Float32Array(2 * count), 2);
        const colors = new EditableBuffer(new Uint8Array(4 * count), 4);
        const looks = new EditableBuffer(new Uint8Array(LOOK_BYTES * count), LOOK_BYTES);
        const radii = new EditableBuffer(network.r, 1);
        const transmissionEnds = new EditableBuffer(new Float32Array(4 * count), 4);
        const transmissionColors = new EditableBuffer(new Uint8Array(4 * count), 4);
        const shared = {
            aPosition: { buffer: positions.buffer, format: "float32x2" },
            aColor: { buffer: colors.buffer, format: "unorm8x4" },
            aLook: { buffer: looks.buffer, format: "uint8x4" },
        } as const;
        const people = new Mesh({
            geometry: new Geometry({ attributes: { ...shared, aRadius: { buffer: radii.buffer, format: "float32" } }, topology: "point-list" }),
            shader: this.points.shader,
        });
        const links = new Mesh({
            geometry: new Geometry({ attributes: { aPosition: shared.aPosition }, indexBuffer: network.links, topology: "line-list" }),
            shader: this.lines.shader,
        });
        // One line (end 0 → end 1) drawn once per transmission so far.
        const transmissions = new Mesh({
            geometry: new Geometry({
                attributes: {
                    aEnd: { buffer: new Float32Array([0, 1]), format: "float32" },
                    aFrom: { buffer: transmissionEnds.buffer, format: "float32x2", stride: 16, offset: 0, instance: true },
                    aTo: { buffer: transmissionEnds.buffer, format: "float32x2", stride: 16, offset: 8, instance: true },
                    aColor: { buffer: transmissionColors.buffer, format: "unorm8x4", instance: true },
                },
                topology: "line-list",
                instanceCount: 0,
            }),
            shader: this.transmissionLines.shader,
        });
        this.meshes = { positions, colors, looks, transmissionEnds, transmissionColors, people, links, transmissions };
        this.linkLayer.addChild(links);
        this.world.addChild(this.linkLayer, transmissions, this.halos, people, this.rings);

        this.shown = new Uint8Array(count).fill(NOT_SHOWN);
        this.shownParent = new Int32Array(count).fill(-1);
        this.shownShade = new Uint8Array(count);
        this.currentColor = new Uint32Array(count);
        this.fromColor = new Uint32Array(count);
        this.toColor = new Uint32Array(count);
        this.currentScale = new Float32Array(count);
        this.fromScale = new Float32Array(count);
        this.toScale = new Float32Array(count);
        this.currentAlpha = new Float32Array(count);
        this.fromAlpha = new Float32Array(count);
        this.toAlpha = new Float32Array(count);
        this.start = new Float64Array(count);

        // A new network starts whole.
        this.view = FULL_VIEW;
        this.onViewChange(1);
        this.fit();
        // Set here rather than at start-up: only the renderer in use receives networks (see `destroy`).
        this.host.pointOf = this.pointOf;
        this.host.dataset.nodeCount = String(count);
        this.host.dataset.firstNode = count > 0 ? `${network.x[0].toFixed(1)},${network.y[0].toFixed(1)}` : "";
    }

    /** Each person's distant contacts, as a compact list (both directions). */
    private indexDistant(network: NetworkInfo) {
        const start = new Int32Array(network.count + 1);
        const pairs = network.distant;
        for (let k = 0; k < pairs.length; k++) start[pairs[k] + 1]++;
        for (let i = 0; i < network.count; i++) start[i + 1] += start[i];
        const fill = start.slice(0, -1);
        const list = new Int32Array(pairs.length);
        for (let k = 0; k < pairs.length; k += 2) {
            list[fill[pairs[k]]++] = pairs[k + 1];
            list[fill[pairs[k + 1]]++] = pairs[k];
        }
        this.distantStart = start;
        this.distantList = list;
    }

    private isDistant(a: number, b: number) {
        for (let k = this.distantStart[a]; k < this.distantStart[a + 1]; k++) if (this.distantList[k] === b) return true;
        return false;
    }

    /**
     * A simulated day (or a setup change): restyle only the people whose compartment changed: from the engine's
     * change list when it is relative to the frame drawn last, else by comparing everyone.
     */
    setFrame(frame: NetworkFrame) {
        if (!this.network || frame.states.length !== this.network.count) return;
        const first = this.frame === null;
        const incremental = !first && frame.basedOn >= 0 && frame.basedOn === this.frameId;
        this.frame = frame;
        this.frameId = frame.id;
        const now = performance.now();
        if (incremental) for (const node of frame.changed) this.show(frame, node, now, false);
        else for (let node = 0; node < frame.states.length; node++) this.show(frame, node, now, first);
        const { transmissions } = this.meshes!;
        transmissions.geometry.instanceCount = this.transmissionSlots;
        transmissions.visible = this.transmissionSlots > 0;
        this.styleDistantInfections();
        this.drawHalosAndIndexCases();
        this.requestRender();
    }

    /** Brings one person's drawing up to `frame`, if it changed. */
    private show(frame: NetworkFrame, node: number, now: number, instant: boolean) {
        const state = frame.states[node];
        const parent = frame.infectedBy[node];
        const shade = Math.round(frame.shade[node] / SHADE_STEP);
        const parentChanged = parent !== this.shownParent[node];
        if (state === this.shown[node] && !parentChanged && shade === this.shownShade[node]) return;
        this.shown[node] = state;
        this.shownParent[node] = parent;
        this.shownShade[node] = shade;
        this.restyle(node, now, instant);
        if (parentChanged) this.trackDistant(node);
        if (this.crowd && !this.styles[state]?.infected) this.dropTransmission(node);
        else if (parentChanged || this.transmissionSlot[node] < 0) this.placeTransmission(node);
        else this.colorTransmission(node);
    }

    setInteraction(editable: boolean, onPick: (node: number) => void) {
        this.onPick = onPick;
        if (editable === this.editable) return;
        this.editable = editable;
        if (!editable) this.setHovered(-1);
    }

    /** Hears the zoom when it changes (1 = whole network). */
    setOnZoom(onZoom: (zoom: number) => void) {
        this.onViewChange = onZoom;
    }

    /** Shows the whole network again. */
    resetView() {
        this.setView(FULL_VIEW);
    }

    setLabel(label: string) {
        if (label === this.label) return;
        this.label = label;
        this.drawHalosAndIndexCases();
        this.requestRender();
    }

    setReducedMotion(reducedMotion: boolean) {
        this.reducedMotion = reducedMotion;
    }

    /** Milliseconds per simulated day: transitions take at most that long (none when days fly by). */
    setDayMs(dayMs: number) {
        this.transitionMs = Math.min(TRANSITION_MS, dayMs);
    }

    /** A different model: new compartments, colours and marks. The next frame (from the new run) restyles everyone. */
    setStyles(styles: CompartmentStyle[]) {
        if (styles === this.styles) return;
        this.styles = styles;
        this.frame = null;
        this.palette = readPalette(this.host, styles);
        this.shown.fill(NOT_SHOWN);
        this.frameId = -1;
    }

    private setPalette(palette: NetworkPalette) {
        this.palette = palette;
        if (!this.network) return;
        this.styleLinks();
        // Forget what is drawn so the next frame restyles everyone in the new colours.
        this.shown.fill(NOT_SHOWN);
        this.frameId = -1;
        if (this.frame) this.setFrame({ ...this.frame });
    }

    /* ─── Layout ─── */

    /** Stretches the world to the canvas and repositions everything (only on resize or a new network). */
    private fit() {
        const { clientWidth: width, clientHeight: height } = this.host;
        if (!width || !height) return;
        this.app.renderer.resize(width, height);
        const network = this.network;
        const meshes = this.meshes;
        if (network && meshes) {
            this.scaleX = width / network.width;
            this.scaleY = height / network.height;
            const positions = meshes.positions.data;
            for (let i = 0; i < network.count; i++) {
                positions[2 * i] = network.x[i] * this.scaleX;
                positions[2 * i + 1] = network.y[i] * this.scaleY;
            }
            meshes.positions.touchAll();
            for (let slot = 0; slot < this.transmissionSlots; slot++) this.placeEnds(slot);
            // Zoom in until people are comfortably apart, however crowded the network.
            this.maxZoom = Math.max(MAX_VIEW_ZOOM, MIN_ZOOMED_SPACING / Math.max(1e-6, this.spacing(1)));
            this.view = clampView(this.view, width, height, this.maxZoom);
            // Mark sizes and link density depend on the fit too.
            this.markScale = 0;
            this.applyView();
            this.cacheLinks(true);
        }
        this.requestRender();
    }

    private setView(view: View) {
        if (view.k === this.view.k && view.x === this.view.x && view.y === this.view.y) return;
        if (view.k !== this.view.k) this.onViewChange(view.k);
        this.view = view;
        this.viewChanged = true;
        if (!this.press?.panning) this.app.canvas.style.cursor = this.hovered >= 0 ? "pointer" : view.k > 1 ? "grab" : "";
        this.requestRender();
    }

    /**
     * Moves the camera. Panning only moves the world container; zooming also sets the marks' size (so they keep their
     * on-screen size, growing a little as the view zooms in), the links' density fade, and redraws the few overlays.
     */
    private applyView() {
        if (!this.network) return;
        const { k, x, y } = this.view;
        this.world.scale.set(k);
        this.world.position.set(x, y);
        if (k !== this.markScale) {
            this.markScale = k;
            const fitted = Math.min(MAX_DOT_ZOOM, Math.max(MIN_DOT_ZOOM, Math.sqrt(this.scaleX * this.scaleY)));
            // Crowded networks' dots also catch up on what they were shrunk by, with the zoom's fourth root.
            const catchUp = Math.min(this.crowding, k ** 0.25);
            this.zoom = Math.min(Math.max(fitted, this.maxDotZoom), fitted * Math.sqrt(k) * catchUp);
            this.points.uniforms.uniforms.uZoom = this.zoom;
            this.points.uniforms.update();
            this.styleLinks();
            this.drawHalosAndIndexCases();
            this.cacheLinks();
        } else {
            this.placeLabels();
        }
    }

    /** Pans while a press is dragged on a zoomed view; true while it is a drag (so it isn't a hover). */
    private drag(event: PointerEvent) {
        const press = this.press;
        if (!press) return false;
        const [dx, dy] = [event.clientX - press.x, event.clientY - press.y];
        if (!press.panning && Math.hypot(dx, dy) < DRAG_THRESHOLD) return false;
        if (!press.panning) {
            press.panning = true;
            this.setHovered(-1);
            this.app.canvas.style.cursor = "grabbing";
        }
        const { width, height } = this.app.screen;
        this.setView(panBy(press.view, dx, dy, width, height, this.maxZoom));
        return true;
    }

    /* ─── Drawing ─── */

    /** A person's size relative to their dot radius: their compartment's scale, and larger when hovered. */
    private targetScale(node: number) {
        const style = this.styles[this.shown[node]];
        return (style?.scale ?? 1) * (node === this.hovered ? HOVER_SCALE : 1);
    }

    /** Sets a person's target look (and starts its transition unless motion is reduced, the network is large, or this is the first frame). */
    private restyle(node: number, now: number, instant: boolean) {
        const style = this.styles[this.shown[node]];
        this.meshes!.looks.data[LOOK_BYTES * node + LOOK.shape] = SHAPE[style.shape];
        // Crowds never animate, so there is no transition to keep track of: a large outbreak restyles 100,000s a step.
        if (this.crowd) {
            this.writeStyle(node, this.colorOf(node), this.targetScale(node), style.alpha);
            return;
        }
        this.fromColor[node] = this.currentColor[node];
        this.fromScale[node] = this.currentScale[node];
        this.fromAlpha[node] = this.currentAlpha[node];
        this.toColor[node] = this.colorOf(node);
        this.toScale[node] = this.targetScale(node);
        this.toAlpha[node] = style.alpha;
        this.start[node] = now;
        const animate = !instant && !this.reducedMotion && this.transitionMs >= MIN_TRANSITION_MS;
        if (animate) this.animating.add(node);
        else {
            this.animating.delete(node);
            this.applyStyle(node, 1);
        }
    }

    private applyStyle(node: number, t: number) {
        const color = t >= 1 ? this.toColor[node] : mix(this.fromColor[node], this.toColor[node], t);
        const scale = this.fromScale[node] + (this.toScale[node] - this.fromScale[node]) * t;
        const alpha = this.fromAlpha[node] + (this.toAlpha[node] - this.fromAlpha[node]) * t;
        this.currentColor[node] = color;
        this.currentScale[node] = scale;
        this.currentAlpha[node] = alpha;
        this.writeStyle(node, color, scale, alpha);
    }

    /** Writes a person's colour, size and opacity for the GPU. */
    private writeStyle(node: number, color: number, scale: number, alpha: number) {
        const meshes = this.meshes!;
        writeColor(meshes.colors.data, 4 * node, color, alpha);
        meshes.colors.touch(node);
        meshes.looks.data[LOOK_BYTES * node + LOOK.scale] = Math.min(255, Math.round(scale * LOOK_SCALE_STEPS));
        meshes.looks.touch(node);
    }

    /**
     * The links' colour, faded as people crowd together on screen (and left out when they'd only be a grey wash), and
     * the distant transmissions' opacity with them.
     */
    private styleLinks() {
        const network = this.network;
        const meshes = this.meshes;
        if (!network || !meshes) return;
        const spacing = this.spacing(this.view.k);
        const fade = Math.min(1, Math.max(MIN_LINK_ALPHA, spacing / FULL_LINK_SPACING));
        meshes.links.visible = spacing >= HIDDEN_LINK_SPACING;
        const [r, g, b] = channels(this.palette.edge);
        const color = this.lines.uniforms.uniforms.uLineColor as Float32Array;
        color.set([r / 255, g / 255, b / 255, fade]);
        this.lines.uniforms.update();
        // Settled transmissions are grey like the links, and fade (or go) with them.
        this.transmissionLines.uniforms.uniforms.uSettledAlpha = meshes.links.visible ? fade : 0;
        this.styleDistantInfections();
    }

    /** Typical distance between neighbours on screen (pixels) at view zoom `k`. */
    private spacing(k: number) {
        const network = this.network!;
        return Math.sqrt((network.width * network.height) / Math.max(1, network.count)) * Math.sqrt(this.scaleX * this.scaleY) * k;
    }

    /** Infections along distant contacts: faint, and fainter the more there are. */
    private styleDistantInfections() {
        // Their total ink stays about constant: each long line fainter the more there are.
        const crowd = Math.min(1, DISTANT_TRANSMISSIONS_SHOWN / Math.max(1, this.distantInfections));
        this.transmissionLines.uniforms.uniforms.uFaintAlpha = DISTANT_TRANSMISSION_ALPHA * crowd;
        this.transmissionLines.uniforms.update();
    }

    /** Draws the links once into a texture at the whole-network view (redrawn when they change); live when zoomed. */
    private cacheLinks(changed = false) {
        const whole = this.view.k === 1;
        if (whole && !this.linkLayer.isCachedAsTexture) {
            this.linkLayer.cacheAsTexture({ resolution: this.app.renderer.resolution, antialias: true });
        } else if (!whole && this.linkLayer.isCachedAsTexture) {
            this.linkLayer.cacheAsTexture(false);
        } else if (whole && changed) {
            this.linkLayer.updateCacheTexture();
        }
    }

    /** The link that infected `node`, from its infector (in the slot `node` got on first being infected), and its colour. */
    private placeTransmission(node: number) {
        const parent = this.shownParent[node];
        let slot = this.transmissionSlot[node];
        if (slot < 0) {
            if (parent < 0) return;
            slot = this.transmissionSlot[node] = this.transmissionSlots++;
            this.slotPerson[slot] = node;
        }
        this.placeEnds(slot);
        this.colorTransmission(node);
    }

    /** Gives up `node`'s transmission slot, if any; the last slot's moves into its place, so the slots stay packed. */
    private dropTransmission(node: number) {
        const slot = this.transmissionSlot[node];
        if (slot < 0) return;
        this.transmissionSlot[node] = -1;
        const last = --this.transmissionSlots;
        if (slot === last) return;
        const moved = this.slotPerson[last];
        this.slotPerson[slot] = moved;
        this.transmissionSlot[moved] = slot;
        const { transmissionEnds: ends, transmissionColors: colors } = this.meshes!;
        ends.data.copyWithin(4 * slot, 4 * last, 4 * last + 4);
        colors.data.copyWithin(4 * slot, 4 * last, 4 * last + 4);
        ends.touch(slot);
        colors.touch(slot);
    }

    /** Whether `node` was infected along a distant contact, and how many were. */
    private trackDistant(node: number) {
        const parent = this.shownParent[node];
        const distant = parent >= 0 && this.isDistant(parent, node) ? 1 : 0;
        if (distant === this.distantInfection[node]) return;
        this.distantInfections += distant ? 1 : -1;
        this.distantInfection[node] = distant;
    }

    /** A transmission's ends, from the fitted positions (zero length if its person has no infector now). */
    private placeEnds(slot: number) {
        const meshes = this.meshes!;
        const node = this.slotPerson[slot];
        const parent = this.shownParent[node];
        const from = parent >= 0 ? parent : node;
        const [positions, ends] = [meshes.positions.data, meshes.transmissionEnds.data];
        ends[4 * slot] = positions[2 * from];
        ends[4 * slot + 1] = positions[2 * from + 1];
        ends[4 * slot + 2] = positions[2 * node];
        ends[4 * slot + 3] = positions[2 * node + 1];
        meshes.transmissionEnds.touch(slot);
    }

    /** In the colour of the infected person's compartment while they're infected; grey (like a contact link) after. */
    private colorTransmission(node: number) {
        const slot = this.transmissionSlot[node];
        if (slot < 0) return;
        const meshes = this.meshes!;
        const active = this.styles[this.shown[node]]?.infected ?? false;
        const distant = this.distantInfection[node] === 1;
        const color = active ? this.colorOf(node) : this.palette.edge;
        const kind = active
            ? distant
                ? TRANSMISSION_KIND.activeDistant
                : TRANSMISSION_KIND.active
            : distant
              ? TRANSMISSION_KIND.settledDistant
              : TRANSMISSION_KIND.settled;
        const bytes = meshes.transmissionColors.data;
        bytes[4 * slot] = (color >> 16) & 255;
        bytes[4 * slot + 1] = (color >> 8) & 255;
        bytes[4 * slot + 2] = color & 255;
        bytes[4 * slot + 3] = kind;
        meshes.transmissionColors.touch(slot);
    }

    /** A person's colour: their compartment's, faded towards susceptible as their immunity wanes. */
    private colorOf(node: number) {
        const state = this.shown[node];
        const base = this.palette.compartments[state];
        const fade = this.palette.fade[state];
        return fade === null || fade === undefined ? base : mix(base, fade, Math.min(1, (this.shownShade[node] * SHADE_STEP) / 255));
    }

    /** Superspreader halos and the ring on each initial infected, in world units (sized for the view's zoom). */
    private drawHalosAndIndexCases() {
        const network = this.network;
        const frame = this.frame;
        if (!network || !frame) return;
        const k = this.markScale || 1;
        const radius = (node: number) => network.r[node] * this.zoom;
        const [x, y] = [(node: number) => network.x[node] * this.scaleX, (node: number) => network.y[node] * this.scaleY];

        // Superspreaders: everyone who infected at least a handful of others, haloed in their own colour, the halo
        // growing with how many they infected. On a huge outbreak, only the biggest (the engine lists them).
        this.halos.clear();
        const list = frame.superspreaders;
        for (let at = 0; at < list.length; at += 2) {
            const person = list[at];
            const infected = list[at + 1];
            const state = frame.states[person];
            const scale = Math.min(
                SUPERSPREADER_HALO_MAX_SCALE,
                SUPERSPREADER_HALO_SCALE + SUPERSPREADER_HALO_GROWTH * (infected - SUPERSPREADER_MIN_INFECTED),
            );
            this.halos.circle(x(person), y(person), (radius(person) * scale) / k).stroke({
                width: SUPERSPREADER_HALO_STROKE / k,
                color: this.colorOf(person),
                alpha: SUPERSPREADER_HALO_OPACITY * (this.styles[state]?.alpha ?? 1),
            });
        }

        this.rings.clear();
        for (const index of frame.indexCases) {
            this.rings.circle(x(index), y(index), (radius(index) * INDEX_RING_SCALE + INDEX_RING_GAP) / k);
        }
        if (frame.indexCases.length > 0) this.rings.stroke({ width: INDEX_RING_STROKE / k, color: this.palette.ink });
        this.placeLabels();
    }

    /** The "Initial infected" labels, in screen space (they follow the view but never scale). */
    private placeLabels() {
        const network = this.network;
        const frame = this.frame;
        if (!network || !frame) return;
        // Labels only while there are few enough to read; reuse the text objects.
        const labelled = frame.indexCases.length <= MAX_LABELLED_INDEX_CASES ? frame.indexCases : [];
        const restyle = this.labelPalette !== this.palette;
        this.labelPalette = this.palette;
        while (this.labels.children.length > labelled.length) this.labels.removeChildAt(this.labels.children.length - 1).destroy();
        labelled.forEach((index, i) => {
            let text = this.labels.children[i] as Text | undefined;
            const created = !text;
            if (!text) {
                text = new Text({ text: "", resolution: (window.devicePixelRatio || 1) * 2 });
                this.labels.addChild(text);
            }
            const { x: screenX, y: screenY } = this.pointOf(index)!;
            const placement = indexLabelPlacement({ x: screenX, y: screenY, r: network.r[index] * this.zoom }, this.app.screen.width);
            if (text.text !== this.label) text.text = this.label;
            if (created || restyle) {
                text.style = {
                    fontFamily: this.palette.monoFont,
                    fontSize: INDEX_LABEL_FONT_SIZE,
                    fontWeight: "500",
                    fill: this.palette.text,
                    stroke: { color: this.palette.page, width: INDEX_LABEL_HALO, join: "round" },
                };
            }
            // SVG-style placement: `y` is the baseline; anchor x by the label's alignment.
            text.anchor.set(placement.anchor === "start" ? 0 : placement.anchor === "end" ? 1 : 0.5, 0.8);
            text.position.set(screenX, placement.y);
        });
    }

    /* ─── Interaction and frames ─── */

    private personAt(event: MouseEvent) {
        if (!this.network || !this.grid) return -1;
        const rect = this.app.canvas.getBoundingClientRect();
        // Back to world units for the grid (undoing the view, then the fit); the hit radius is in screen pixels, so
        // convert it too.
        const { k, x: offsetX, y: offsetY } = this.view;
        const x = (event.clientX - rect.left - offsetX) / k / this.scaleX;
        const y = (event.clientY - rect.top - offsetY) / k / this.scaleY;
        return this.grid.nearestWithin(x, y, HIT_RADIUS / (Math.min(this.scaleX, this.scaleY) * k));
    }

    private setHovered(node: number) {
        if (node === this.hovered) return;
        const previous = this.hovered;
        this.hovered = node;
        if (!this.press?.panning) this.app.canvas.style.cursor = node >= 0 ? "pointer" : this.view.k > 1 ? "grab" : "";
        const now = performance.now();
        for (const changed of [previous, node]) if (changed >= 0 && this.frame && this.shown[changed] !== NOT_SHOWN) this.restyle(changed, now, false);
        this.requestRender();
    }

    private requestRender() {
        if (this.frameRequest) return;
        this.frameRequest = requestAnimationFrame((now) => {
            this.frameRequest = 0;
            if (this.viewChanged) {
                this.viewChanged = false;
                this.applyView();
            }
            for (const node of this.animating) {
                const t = Math.min(1, (now - this.start[node]) / this.transitionMs);
                this.applyStyle(node, easeOut(Math.max(0, t)));
                if (t >= 1) this.animating.delete(node);
            }
            const meshes = this.meshes;
            if (meshes) {
                for (const buffer of [meshes.positions, meshes.colors, meshes.looks, meshes.transmissionEnds, meshes.transmissionColors]) buffer.flush();
            }
            this.app.render();
            if (this.animating.size > 0) this.requestRender();
        });
    }
}
