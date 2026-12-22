import { type CSSProperties, type ReactNode, useLayoutEffect, useRef } from "react";
import { InfoCircle } from "@untitledui/icons";
import type { SliderProps as AriaSliderProps } from "react-aria-components";
import {
    Label as AriaLabel,
    Slider as AriaSlider,
    SliderOutput as AriaSliderOutput,
    SliderThumb as AriaSliderThumb,
    SliderTrack as AriaSliderTrack,
    useLocale,
} from "react-aria-components";
import { InfoTooltip } from "@/components/base/info-tooltip/info-tooltip";
import { useWheelAdjust } from "@/hooks/use-wheel-adjust";
import { cx } from "@/utils/cx";
import { logScale } from "@/utils/log-scale";

interface SliderProps extends Omit<AriaSliderProps<number>, "children" | "className"> {
    label: string;
    /** Read by screen readers after the visible label, e.g. the full name of a short inline label. */
    labelSuffix?: string;
    /** A small glyph before the label (e.g. a legend key). */
    labelIcon?: ReactNode;
    /** What the slider does: shown in a tooltip from the glyph before the label (an (i) when there is no glyph). */
    help?: ReactNode;
    /**
     * `stacked`: label and value above the track (default).
     * `inline`: label, track and value on one row, for compact groups such as `SliderGroup`.
     */
    layout?: "stacked" | "inline";
    /** Fill and handle color (any CSS color). Defaults to the brand color. */
    color?: string;
    /** The unfilled track's color, when the rest of the range means something too (e.g. survivors beside deaths). */
    trackColor?: string;
    /** The handle's outline; defaults to the fill color. A neutral one suits a track coloured on both sides. */
    thumbColor?: string;
    /** Writes the value shown beside the track (e.g. a word at the end of the range); defaults to `formatOptions`. */
    formatValue?: (value: number) => string;
    /**
     * A logarithmic track, for values spanning orders of magnitude (0.005% to 50%): `min` (the smallest value above 0)
     * up to `maxValue`, with the first sliver of the track for exactly 0. Values round to two significant figures.
     */
    logarithmic?: { min: number };
    className?: string;
}

/**
 * Single-thumb slider. Pass `formatOptions` (Intl.NumberFormat options, e.g. `{ style: "unit", unit: "day" }`)
 * for locale-aware values. Adapted from Untitled UI's slider: same track and handle tokens, compact size.
 *
 * The value slot is sized to the widest value the slider can show, so dragging never re-wraps the label.
 */
export const Slider = ({
    label,
    labelSuffix,
    labelIcon,
    help,
    layout = "stacked",
    color,
    trackColor,
    thumbColor,
    formatValue,
    logarithmic,
    minValue = 0,
    maxValue = 100,
    formatOptions,
    className,
    ...props
}: SliderProps) => {
    const { locale } = useLocale();
    // The ends plus one step in from each end, so fractional values ("0.01%", "9.99%") are covered too.
    const formatter = new Intl.NumberFormat(locale, formatOptions);
    const step = props.step ?? 1;
    const widestValue = [minValue, maxValue, minValue + step, maxValue - step]
        .map((value) => formatValue?.(value) ?? formatter.format(value))
        .reduce((widest, text) => (text.length > widest.length ? text : widest));

    // A log scale runs the underlying slider on positions 0…1 and converts to and from values.
    const scale = logarithmic ? logScale(logarithmic.min, maxValue) : null;
    const show = (value: number) => formatValue?.(value) ?? formatter.format(value);
    const value = props.value ?? props.defaultValue ?? minValue;
    const scaled = scale
        ? {
              value: scale.toPosition(value),
              minValue: 0,
              maxValue: 1,
              step: 0.001,
              onChange: (position: number) => props.onChange?.(scale.fromPosition(position)),
              onChangeEnd: props.onChangeEnd && ((position: number) => props.onChangeEnd?.(scale.fromPosition(position))),
          }
        : { minValue, maxValue, formatOptions };
    // The scroll wheel moves it too, in the slider's own units (a log track's in positions along it).
    const rootRef = useRef<HTMLDivElement>(null);
    useWheelAdjust(rootRef, {
        value: scale ? scale.toPosition(value) : value,
        min: scale ? 0 : minValue,
        max: scale ? 1 : maxValue,
        step: scale ? 0.001 : step,
        disabled: props.isDisabled,
        onChange: props.onChange && ((next: number) => props.onChange?.(scale ? scale.fromPosition(next) : next)),
    });
    // Screen readers hear the value, not the position (the slider's own text would be the position).
    const inputRef = useRef<HTMLInputElement>(null);
    useLayoutEffect(() => {
        if (scale) inputRef.current?.setAttribute("aria-valuetext", show(value));
    });

    const accent = {
        "--slider-accent": color ?? "var(--color-bg-brand-solid)",
        "--slider-track": trackColor ?? "var(--color-bg-quaternary)",
        "--slider-thumb": thumbColor ?? "var(--slider-accent)",
    } as CSSProperties;

    // With help, the glyph before the label explains the slider (a button outside the label, so it doesn't move focus
    // to the slider).
    // Every glyph sits in the same box, so labels line up whatever the key (a dot, a ring, a cross, an (i)).
    const key = (
        <span className="inline-flex size-3.5 shrink-0 items-center justify-center">{labelIcon ?? <InfoCircle aria-hidden="true" className="size-3.5" />}</span>
    );
    const glyph = help ? (
        <InfoTooltip
            label={`${label}: ${labelSuffix ?? ""}`.trim().replace(/:$/, "")}
            title={label}
            description={help}
            trigger={key}
            className="-m-1 inline-flex shrink-0 items-center justify-center p-1"
        />
    ) : labelIcon ? (
        key
    ) : null;
    const labelElement = (
        <div className="flex min-w-0 items-center gap-1.5">
            {glyph}
            <AriaLabel className="flex min-w-0 items-center text-sm font-medium text-secondary">
                <span>{label}</span>
                {labelSuffix && <span className="sr-only"> {labelSuffix}</span>}
            </AriaLabel>
        </div>
    );

    const valueElement = (
        // An invisible copy of the widest value reserves the slot; the live value sits on top of it.
        // Inline rows share a minimum value width, so their tracks line up whatever the units.
        <span className={cx("grid shrink-0 justify-items-end font-mono text-xs text-tertiary tabular-nums", layout === "inline" && "w-[12ch]")}>
            <span aria-hidden="true" className="invisible col-start-1 row-start-1 whitespace-nowrap">
                {widestValue}
            </span>
            <AriaSliderOutput className="col-start-1 row-start-1 whitespace-nowrap">
                {({ state }) => (scale ? show(value) : formatValue ? formatValue(state.getThumbValue(0)) : state.getThumbValueLabel(0))}
            </AriaSliderOutput>
        </span>
    );

    const trackElement = (
        <AriaSliderTrack className="relative h-5 w-full min-w-0 cursor-pointer">
            {({ state }) => (
                <>
                    <span className="absolute top-1/2 h-1.5 w-full -translate-y-1/2 rounded-full bg-(--slider-track)" />
                    <span
                        className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-(--slider-accent)"
                        style={{ width: `${state.getThumbPercent(0) * 100}%` }}
                    />
                    <AriaSliderThumb
                        index={0}
                        inputRef={inputRef}
                        className={({ isFocusVisible, isDragging }) =>
                            cx(
                                // One handle in both modes: the surface colour outlined in the fill colour (unless set), so the two always match.
                                "top-1/2 box-border size-4.5 cursor-grab rounded-full bg-surface shadow-md ring-2 ring-(--slider-thumb) transition-transform duration-100 ring-inset",
                                isFocusVisible && "outline-2 outline-offset-2 outline-focus-ring",
                                isDragging && "scale-110 cursor-grabbing",
                            )
                        }
                    />
                </>
            )}
        </AriaSliderTrack>
    );

    return (
        <AriaSlider
            ref={rootRef}
            {...props}
            {...scaled}
            style={accent}
            className={cx(layout === "inline" ? "grid grid-cols-[7rem_1fr_auto] items-center gap-3" : "flex flex-col gap-1.5", className)}
        >
            {layout === "inline" ? (
                <>
                    {labelElement}
                    {trackElement}
                    {valueElement}
                </>
            ) : (
                <>
                    <div className="flex items-baseline justify-between gap-3">
                        {labelElement}
                        {valueElement}
                    </div>
                    {trackElement}
                </>
            )}
        </AriaSlider>
    );
};

/**
 * A heading over related inline sliders: its title, an optional (i) tooltip explaining the group, and an optional
 * control at the end of the row (a switch that turns the group on). Children: the rows, if any are shown.
 */
export const SliderGroup = ({
    label,
    info,
    action,
    children,
    className,
}: {
    label: string;
    info?: ReactNode;
    action?: ReactNode;
    children?: ReactNode;
    className?: string;
}) => (
    <div role="group" aria-label={label} className={cx("flex flex-col gap-1.5", className)}>
        <div className="flex min-h-5 items-center gap-1">
            <p aria-hidden="true" className="text-sm font-medium text-primary">
                {label}
            </p>
            {info}
            {action && <div className="ml-auto flex items-center">{action}</div>}
        </div>
        {children && <div className="flex flex-col gap-1">{children}</div>}
    </div>
);
