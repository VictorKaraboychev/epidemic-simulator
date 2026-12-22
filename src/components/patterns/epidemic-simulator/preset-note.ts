import type { PathogenProfile } from "epidemic-engine/advanced";
import { R0_CAP_TOLERANCE } from "@/components/patterns/epidemic-simulator/constants";

/**
 * The small note under the presets: a warning when this network can't reach the preset's R₀, otherwise where the
 * preset's values and sources are (or, for Custom, what to set).
 */
export const presetNote = (preset: PathogenProfile | null, maxR0: number) => {
    if (!preset) return { key: "customSummary", capped: false } as const;
    if (maxR0 < preset.values.r0.value * R0_CAP_TOLERANCE) return { key: "capped", capped: true } as const;
    return { key: "sourcesHint", capped: false } as const;
};
