/**
 * WebGL 2 programs for the network: every person is one point and every link one line, drawn straight from typed
 * arrays in a single call each, so a million people cost no more scene objects than ten.
 * Positions are in the fitted world; Pixi supplies the camera (`uWorldTransformMatrix`) and the container's transform
 * and alpha (`uTransformMatrix`, `uColor`).
 */
import { Buffer, BufferUsage, GlProgram, Shader, UniformGroup } from "pixi.js";
import { CROSS_TEXTURE_STROKE, DOT_TEXTURE_RADIUS, RING_TEXTURE_STROKE } from "@/components/patterns/epidemic-simulator/constants";

/** Mark shapes, as stored in each person's look. */
export const SHAPE = { dot: 0, ring: 1, cross: 2 } as const;
/** A person's size relative to their dot radius is stored in a byte, in steps of 1/`LOOK_SCALE_STEPS`. */
export const LOOK_SCALE_STEPS = 64;
/** Bytes per person in the look: size, shape, two unused (keeping it four-byte aligned). */
export const LOOK_BYTES = 4;
export const LOOK = { scale: 0, shape: 1 } as const;

/** Below this radius (device pixels) every mark is drawn as a plain dot: a ring or cross that small reads as a dot anyway. */
const MIN_SHAPED_RADIUS = 2.5;
/** Below this radius (device pixels) a dot spreads its area over the nearest pixels instead of drawing a disc. */
const SUBPIXEL_RADIUS = 0.7;

const HEADER = /* glsl */ `#version 300 es
precision highp float;
`;

const TRANSFORM = /* glsl */ `
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
uniform vec4 uColor;

vec4 project(vec2 position) {
    mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
    return vec4((mvp * vec3(position, 1.0)).xy, 0.0, 1.0);
}
`;

const POINTS_VERTEX = /* glsl */ `${HEADER}
in vec2 aPosition;
in vec4 aColor;
in float aRadius;
in vec4 aLook;
${TRANSFORM}
uniform float uPixelRatio;
uniform float uZoom;

out vec4 vColor;
out float vRadius;
out float vShape;
out float vSize;

void main(void) {
    gl_Position = project(aPosition);
    // Radius in world units, times the person's size (look.x) and the view's mark zoom, in device pixels.
    float radius = aRadius * (aLook.x / ${LOOK_SCALE_STEPS.toFixed(1)}) * uZoom * uPixelRatio;
    vRadius = radius;
    vShape = radius < ${MIN_SHAPED_RADIUS.toFixed(1)} ? 0.0 : aLook.y;
    vSize = 2.0 * ceil(radius) + 2.0;
    gl_PointSize = vSize;
    vColor = vec4(aColor.rgb, aColor.a * uColor.a);
}
`;

const POINTS_FRAGMENT = /* glsl */ `${HEADER}
in vec4 vColor;
in float vRadius;
in float vShape;
in float vSize;
out vec4 finalColor;

void main(void) {
    vec2 p = (gl_PointCoord - 0.5) * vSize;
    float r = vRadius;
    float coverage;
    if (r < ${SUBPIXEL_RADIUS.toFixed(1)}) {
        // A tent over the neighbouring pixels carrying the dot's area, so a dense crowd shades evenly.
        coverage = max(0.0, 1.0 - abs(p.x)) * max(0.0, 1.0 - abs(p.y)) * min(1.0, 3.14159 * r * r);
    } else if (vShape < 0.5) {
        coverage = clamp(r - length(p) + 0.5, 0.0, 1.0);
    } else if (vShape < 1.5) {
        float halfStroke = r * ${(RING_TEXTURE_STROKE / DOT_TEXTURE_RADIUS / 2).toFixed(4)};
        coverage = clamp(halfStroke - abs(length(p) - (r - halfStroke)) + 0.5, 0.0, 1.0);
    } else {
        // Two diagonal strokes with round ends: folded onto one diagonal by symmetry.
        float halfStroke = r * ${(CROSS_TEXTURE_STROKE / DOT_TEXTURE_RADIUS / 2).toFixed(4)};
        float arm = r - halfStroke;
        vec2 q = abs(p);
        float t = clamp((q.x + q.y) * 0.5, 0.0, arm);
        coverage = clamp(halfStroke - length(q - vec2(t)) + 0.5, 0.0, 1.0);
    }
    float alpha = vColor.a * coverage;
    if (alpha <= 0.0) discard;
    finalColor = vec4(vColor.rgb * alpha, alpha);
}
`;

/**
 * Transmission links, one instance each: its two ends and its colour, so it never depends on which end the GPU takes
 * flat values from. The colour's alpha byte codes the kind (`TRANSMISSION_KIND`): drawn in full while the person it
 * infected is still infected, at the contact links' opacity once they're not (it's grey by then), and faint if it
 * came along a distant contact.
 */
const TRANSMISSION_VERTEX = /* glsl */ `${HEADER}
in float aEnd;
in vec2 aFrom;
in vec2 aTo;
in vec4 aColor;
${TRANSFORM}
uniform float uFaintAlpha;
uniform float uSettledAlpha;
out vec4 vColor;

void main(void) {
    gl_Position = project(mix(aFrom, aTo, aEnd));
    float kind = floor(aColor.a * 3.0 + 0.5);
    float alpha = (kind == 1.0 || kind == 0.0 ? uFaintAlpha : 1.0) * (kind == 2.0 || kind == 0.0 ? uSettledAlpha : 1.0);
    vColor = vec4(aColor.rgb, alpha * uColor.a);
}
`;

const TRANSMISSION_FRAGMENT = /* glsl */ `${HEADER}
in vec4 vColor;
out vec4 finalColor;

void main(void) {
    if (vColor.a <= 0.0) discard;
    finalColor = vec4(vColor.rgb * vColor.a, vColor.a);
}
`;

/** A transmission's kind, as its colour's alpha byte: active or settled (no longer infected), local or distant. */
export const TRANSMISSION_KIND = { active: 255, settled: 170, activeDistant: 85, settledDistant: 0 } as const;

const LINKS_VERTEX = /* glsl */ `${HEADER}
in vec2 aPosition;
${TRANSFORM}
uniform vec4 uLineColor;
out vec4 vColor;

void main(void) {
    gl_Position = project(aPosition);
    vColor = vec4(uLineColor.rgb, uLineColor.a * uColor.a);
}
`;

const LINKS_FRAGMENT = /* glsl */ `${HEADER}
in vec4 vColor;
out vec4 finalColor;

void main(void) {
    if (vColor.a <= 0.0) discard;
    finalColor = vec4(vColor.rgb * vColor.a, vColor.a);
}
`;

const program = (vertex: string, fragment: string, name: string) => GlProgram.from({ vertex, fragment, name });

/** People as points: per person a position, a radius, a colour (RGBA bytes) and a look (`LOOK`). */
export const pointsShader = () => {
    const uniforms = new UniformGroup({
        uPixelRatio: { value: 1, type: "f32" },
        uZoom: { value: 1, type: "f32" },
    });
    return { shader: new Shader({ glProgram: program(POINTS_VERTEX, POINTS_FRAGMENT, "network-points"), resources: { uniforms } }), uniforms };
};

/** The links that carried an infection: distant ones drawn at `uFaintAlpha`, settled ones at `uSettledAlpha`. */
export const transmissionShader = () => {
    const uniforms = new UniformGroup({ uFaintAlpha: { value: 0.15, type: "f32" }, uSettledAlpha: { value: 1, type: "f32" } });
    return {
        shader: new Shader({ glProgram: program(TRANSMISSION_VERTEX, TRANSMISSION_FRAGMENT, "network-transmissions"), resources: { uniforms } }),
        uniforms,
    };
};

/** Lines in one colour (the contact links). */
export const linksShader = () => {
    const uniforms = new UniformGroup({ uLineColor: { value: new Float32Array([0, 0, 0, 1]), type: "vec4<f32>" } });
    return { shader: new Shader({ glProgram: program(LINKS_VERTEX, LINKS_FRAGMENT, "network-links"), resources: { uniforms } }), uniforms };
};

/**
 * A GPU buffer the CPU edits in place: changes mark a range, and `flush` uploads just that range before a frame
 * (Pixi uploads one range per buffer per frame, so it covers everything changed since the last flush).
 */
export class EditableBuffer<T extends Float32Array | Uint8Array | Uint32Array> {
    readonly buffer: Buffer;
    private low = Infinity;
    private high = -1;

    constructor(
        readonly data: T,
        /** Array elements per item (e.g. 2 for an x, y pair). */
        private readonly stride: number,
        usage = BufferUsage.VERTEX,
    ) {
        this.buffer = new Buffer({ data, usage: usage | BufferUsage.COPY_DST });
    }

    /** Item `index` changed. */
    touch(index: number) {
        if (index < this.low) this.low = index;
        if (index > this.high) this.high = index;
    }

    touchAll() {
        this.low = 0;
        this.high = this.data.length / this.stride - 1;
    }

    flush() {
        if (this.high < this.low) return;
        const bytes = this.stride * this.data.BYTES_PER_ELEMENT;
        this.buffer.update((this.high - this.low + 1) * bytes, this.low * bytes);
        this.low = Infinity;
        this.high = -1;
    }
}
