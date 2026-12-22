/** Every rate and ratio in the simulator is shown to the same precision. */
export const SIGNIFICANT_DIGITS = 2;

/** 0.0054% · 0.47% · 4.6% · 15% · 95% */
export const PERCENT_FORMAT = { style: "percent", maximumSignificantDigits: SIGNIFICANT_DIGITS } as const;

/** 1.3 · 2.8 · 13 · 0.21 */
export const DECIMAL_FORMAT = { maximumSignificantDigits: SIGNIFICANT_DIGITS } as const;

/** Reproduction numbers: two significant figures, but never past hundredths (0.0098 reads "0.01"), so 4 characters fit. */
export const REPRODUCTION_FORMAT = { maximumSignificantDigits: SIGNIFICANT_DIGITS, maximumFractionDigits: 2, roundingPriority: "lessPrecision" } as const;

/** "7.5 days" · "16.4 days" · "8 days" */
/** People on a chart axis: short at any population (250, 50K, 1M), so the labels fit the axis gutter. */
export const AXIS_COUNT_FORMAT = { notation: "compact", maximumFractionDigits: 1 } as const;

export const DAYS_FORMAT = { style: "unit", unit: "day", unitDisplay: "long", maximumFractionDigits: 1 } as const;

/**
 * The unit a duration in days reads best in, and its length in days: years from a year up, months from two months
 * up, else days. "860 days" reads as "2.4 years", "97 days" as "3.2 months".
 */
export const durationUnit = (days: number) =>
    days >= 365 ? ({ unit: "year", days: 365.25 } as const) : days >= 60 ? ({ unit: "month", days: 30.4375 } as const) : ({ unit: "day", days: 1 } as const);
