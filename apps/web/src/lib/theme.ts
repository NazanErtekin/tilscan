// Seasonal theme (design: "Tema kuralı"). 1-25 December by the user's local date is
// Christmas, every other day is plain. For testing, ?theme=christmas|plain|auto in
// the URL sets the choice, and it is remembered in localStorage.

export type ThemeSetting = "auto" | "christmas" | "plain";
export type Theme = "christmas" | "plain";

export const THEME_KEY = "tilscan-theme";

export function themeForDate(d: Date): Theme {
  return d.getMonth() === 11 && d.getDate() <= 25 ? "christmas" : "plain";
}

export function resolveTheme(setting: ThemeSetting, now: Date = new Date()): Theme {
  return setting === "auto" ? themeForDate(now) : setting;
}

export function isThemeSetting(v: unknown): v is ThemeSetting {
  return v === "auto" || v === "christmas" || v === "plain";
}

/** Whole days from `now` until 25 December (0 on the day itself). */
export function daysUntilChristmas(now: Date = new Date()): number {
  const xmas = new Date(now.getFullYear(), 11, 25);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.round((xmas.getTime() - today.getTime()) / 86_400_000));
}
