import { locale } from "./i18n";

/** How long the bar to measure is. The longer, the less a millimetre misread matters. */
export const barInches = (diagonal: number | null) => (diagonal && diagonal >= 23 ? 10 : 4);
export const cm = (inches: number) => (inches * 2.54).toLocaleString(locale, { maximumFractionDigits: 1 });
