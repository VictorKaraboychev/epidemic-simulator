import type { CompartmentStyle } from "@/components/patterns/epidemic-simulator/sird-style";

/** The network's colours, read from the site's CSS tokens so the WebGL drawing follows the theme. */
export interface NetworkPalette {
    /** One colour per compartment, in model order. */
    compartments: number[];
    /** Per compartment: the colour its people fade towards as immunity wanes, or null. */
    fade: (number | null)[];
    edge: number;
    /** Ring around initial infected. */
    ink: number;
    /** Label text and its halo (the page colour, so links never cross the letters). */
    text: number;
    page: number;
    monoFont: string;
}

const TOKENS = { edge: "--color-sir-edge", ink: "--color-fg-primary", text: "--color-text-primary", page: "--color-page" } as const;

/**
 * Resolves each token to 0xRRGGBB. The browser computes the colour (whatever syntax the token uses: rgb, oklch,
 * color-mix…) on a hidden probe, and a 1×1 canvas turns it into bytes.
 */
export const readPalette = (host: HTMLElement, styles: CompartmentStyle[]): NetworkPalette => {
    const probe = document.createElement("span");
    probe.style.display = "none";
    host.appendChild(probe);
    const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const resolve = (token: string) => {
        probe.style.color = `var(${token})`;
        context.clearRect(0, 0, 1, 1);
        context.fillStyle = getComputedStyle(probe).color;
        context.fillRect(0, 0, 1, 1);
        const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
        return (r << 16) | (g << 8) | b;
    };
    const palette: NetworkPalette = {
        compartments: styles.map((style) => resolve(style.token)),
        fade: styles.map((style) => (style.fadeToken ? resolve(style.fadeToken) : null)),
        edge: resolve(TOKENS.edge),
        ink: resolve(TOKENS.ink),
        text: resolve(TOKENS.text),
        page: resolve(TOKENS.page),
        monoFont: getComputedStyle(document.documentElement).getPropertyValue("--font-mono").trim() || "monospace",
    };
    probe.remove();
    return palette;
};
