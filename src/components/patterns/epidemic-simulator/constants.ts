import { PathogenId } from "epidemic-engine/advanced";

/** Tuning constants for the simulator's view. Model, parameter and layout settings live in `src/lib/epidemic/simulation-config.ts`. */

/* ─── Network marks (pixels, or multiples of a dot's radius) ─── */

/** Clickable area around each person; larger than the dot so it is easy to hit. */
export const HIT_RADIUS = 9;
/** Infected people are drawn larger, and a person under the pointer grows during setup. */
export const INFECTED_SCALE = 1.4;
export const HOVER_SCALE = 1.5;
/** Susceptible people at rest are a touch quieter than the chart's susceptible line. */
export const SUSCEPTIBLE_ALPHA = 0.75;
/** Colour and size changes ease over this long (skipped under reduced motion). */
export const TRANSITION_MS = 300;
/** Every mark (dot, ring, cross) is one shared texture drawn at this radius and scaled down, so it stays crisp. */
export const DOT_TEXTURE_RADIUS = 16;
/** Stroke of the hollow ring (exposed people), at texture size: about a third of the radius. */
export const RING_TEXTURE_STROKE = 5;
/** Stroke of the cross (deaths), at texture size: about 1.75px on a typical dot. */
export const CROSS_TEXTURE_STROKE = 7;
/** The network stretches to fill its canvas; dots and rings grow or shrink with it, within these bounds. */
export const MIN_DOT_ZOOM = 0.5;
export const MAX_DOT_ZOOM = 1.5;
/** Halo radius in dot radii: this, plus a little per extra person infected, up to the maximum. */
export const SUPERSPREADER_HALO_SCALE = 1.8;
export const SUPERSPREADER_HALO_GROWTH = 0.15;
export const SUPERSPREADER_HALO_MAX_SCALE = 4;
export const SUPERSPREADER_HALO_STROKE = 1.5;
export const SUPERSPREADER_HALO_OPACITY = 0.6;
/** Ring around each initial infected: radius × scale + gap. */
export const INDEX_RING_SCALE = 1.4;
export const INDEX_RING_GAP = 3.5;
export const INDEX_RING_STROKE = 1.5;
/** The "Initial infected" label sits above its person, or below when the person is this close to the top. */
export const INDEX_LABEL_FLIP_Y = 28;
/** Label baseline offset from the dot's edge: above, and below (larger, to clear the text's own height). */
export const INDEX_LABEL_OFFSET_ABOVE = 12;
export const INDEX_LABEL_OFFSET_BELOW = 20;
/** Keep the label inside the canvas: anchor it to the near edge when its person is this close to a side. */
export const INDEX_LABEL_EDGE_MARGIN = 56;
/** Halo drawn behind label text in the page colour, so links never cross the letters. */
export const INDEX_LABEL_HALO = 4;
export const INDEX_LABEL_FONT_SIZE = 10;
/** Past this many initial infected (large networks), rings stay but labels are dropped so they don't pile up. */
export const MAX_LABELLED_INDEX_CASES = 5;

/* ─── Card ─── */

/** The presets the home card offers (one row of chips); the full page offers every visible disease. */
export const HOME_PRESETS: readonly PathogenId[] = [
    PathogenId.CovidAncestral,
    PathogenId.CovidOmicron,
    PathogenId.InfluenzaA,
    PathogenId.Rsv,
    PathogenId.Measles,
    PathogenId.Mpox,
    PathogenId.Ebola,
];

/** Chart height in pixels; sized so the chart column balances the parameters column on desktop. */
export const CHART_HEIGHT = 196;
/** Widest deaths share the header can show; reserves its width so the readouts never move. */
export const DEATH_SHARE_SIZER = "(0.00%)";
/**
 * A preset whose R₀ is more than 3% above what this network can reach is flagged as capped
 * (small gaps are bisection noise, not a real ceiling).
 */
export const R0_CAP_TOLERANCE = 0.97;

/* ─── Chart (pixels) ─── */

/** Plot padding: room for the count axis on the left and end labels on the right (more for longer counts: `chartPad`). */
export const CHART_PAD = { top: 10, right: 44, bottom: 24, left: 34 };
/** A 10px monospace character's width, near enough to reserve room for the end labels. */
export const CHART_CHARACTER_WIDTH = 6.2;
/** Width before the first measurement, and the narrowest the chart is drawn. */
export const CHART_INITIAL_WIDTH = 560;
export const CHART_MIN_WIDTH = 240;
/** Recessive grid lines at these shares of the population. */
export const CHART_GRID_SHARES = [0, 0.5, 1];
/** Gap between the count labels and the plot; distance of the day labels from the bottom edge. */
export const CHART_AXIS_LABEL_GAP = 8;
export const CHART_DAY_LABEL_INSET = 4;
export const CHART_LINE_WIDTH = 2;
/** Theory lines: light and dashed, behind the simulation. */
export const CHART_THEORY = { width: 1.5, opacity: 0.45, dash: "4 4" };
/** End labels closer than this are nudged apart. */
export const CHART_END_LABEL_GAP = 13;
/** End label layout: offset from the line's end, then a short line key, then the value. */
export const CHART_END_LABEL_OFFSET = 6;
export const CHART_END_KEY_LENGTH = 8;
export const CHART_END_VALUE_X = 12;
/** Hover markers on each line at the crosshair. */
export const CHART_MARKER_RADIUS = 4;
/** Past this share of the width (in %), the tooltip flips to the left of the crosshair. */
export const CHART_TOOLTIP_FLIP = 60;

/**
 * Zooming the full simulator's network (scroll wheel or pinch): up to this many times the fitted size, or further on
 * crowded networks, until people are at least `MIN_ZOOMED_SPACING` pixels apart.
 */
export const MAX_VIEW_ZOOM = 24;
export const MIN_ZOOMED_SPACING = 24;
/** How fast the wheel zooms: the view scales by e^(−deltaY × this) per wheel event. */
export const WHEEL_ZOOM_SPEED = 0.002;
/**
 * Dots grow with the square root of the view zoom (so zooming in opens space between people), up to this many times
 * their roomy size. On crowded networks, where dots were shrunk to fit, they grow faster (with the zoom to the ¾) until
 * they're back to their usual size.
 */
export const MAX_ZOOMED_DOT_ZOOM = 4;
/** Pointer travel (pixels) before a press becomes a drag (pan) rather than a click. */
export const DRAG_THRESHOLD = 4;

/** Simulated days a second the full simulator's speed control offers (120 runs a simulated year in about three seconds). */
export const SPEEDS = [4, 8, 20, 40, 120];
