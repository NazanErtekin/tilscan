// Seasonal theme. 1 December to 1 January by the user's local date is Christmas, every
// other day is plain. From 26 December its texts are about New Year. For testing,
// ?theme=christmas|plain|auto in the URL sets the choice, and it is remembered in
// localStorage.

export type ThemeSetting = "auto" | "christmas" | "plain";
export type Theme = "christmas" | "plain";

export const THEME_KEY = "tilscan-theme";

export function themeForDate(d: Date): Theme {
  return d.getMonth() === 11 || isNewYearsDay(d) ? "christmas" : "plain";
}

const isNewYearsDay = (d: Date) => d.getMonth() === 0 && d.getDate() === 1;

/** Christmas is over: 26 December to 1 January. The Christmas theme then talks about New Year. */
export function isNewYearSeason(now: Date = new Date()): boolean {
  return (now.getMonth() === 11 && now.getDate() > 25) || isNewYearsDay(now);
}

export function resolveTheme(setting: ThemeSetting, now: Date = new Date()): Theme {
  return setting === "auto" ? themeForDate(now) : setting;
}

export function isThemeSetting(v: unknown): v is ThemeSetting {
  return v === "auto" || v === "christmas" || v === "plain";
}

function daysUntil(day: Date, now: Date): number {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.round((day.getTime() - today.getTime()) / 86_400_000));
}

/** Whole days from `now` until 25 December (0 on the day itself). */
export function daysUntilChristmas(now: Date = new Date()): number {
  return daysUntil(new Date(now.getFullYear(), 11, 25), now);
}

/** Whole days from `now` until 1 January (0 on the day itself). */
export function daysUntilNewYear(now: Date = new Date()): number {
  return isNewYearsDay(now) ? 0 : daysUntil(new Date(now.getFullYear() + 1, 0, 1), now);
}
