"use client";

import { useEffect, useSyncExternalStore } from "react";
import { isThemeSetting, resolveTheme, THEME_KEY, type Theme, type ThemeSetting } from "@/lib/theme";

// The setting comes from ?theme= or localStorage, default auto. No writes here: React
// calls this during render.
function readSetting(): ThemeSetting {
  const fromUrl = new URLSearchParams(window.location.search).get("theme");
  if (isThemeSetting(fromUrl)) return fromUrl;
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (isThemeSetting(saved)) return saved;
  } catch {
    // ignore
  }
  return "auto";
}

const CHANGE = "tilscan-theme-change";

// Re-read when another tab or setThemeSetting changes the saved setting.
function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Save the theme setting (Account screen) and update every useTheme on the page. */
export function setThemeSetting(setting: ThemeSetting) {
  try {
    localStorage.setItem(THEME_KEY, setting);
  } catch {
    // Private mode: nothing to keep.
  }
  const url = new URL(window.location.href);
  if (url.searchParams.has("theme")) {
    // The URL would otherwise keep overriding the new choice.
    url.searchParams.delete("theme");
    window.history.replaceState(window.history.state, "", url);
  }
  window.dispatchEvent(new Event(CHANGE));
}

/** The saved setting itself (auto, christmas or plain); "auto" while server rendering. */
// Remember ?theme= for later visits (after render, not inside it).
function useRememberUrlTheme() {
  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("theme");
    if (!isThemeSetting(fromUrl)) return;
    try {
      localStorage.setItem(THEME_KEY, fromUrl);
    } catch {
      // Private mode: the URL still decides for this visit.
    }
  }, []);
}

export function useThemeSetting(): ThemeSetting {
  return useSyncExternalStore(subscribe, readSetting, () => "auto" as ThemeSetting);
}

/** Current theme; "plain" during server rendering, the real one after hydration. */
export function useTheme(): Theme {
  useRememberUrlTheme();
  return useSyncExternalStore(
    subscribe,
    () => resolveTheme(readSetting()),
    () => "plain" as Theme,
  );
}
