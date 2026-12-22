/** Ends a citation element with a period, unless it already ends in one (e.g. "et al."). */
export const withPeriod = (text: string) => (/[.?!]$/.test(text) ? text : `${text}.`);
