"use client";

import {createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode} from "react";
import {createTheme, CssBaseline, ThemeProvider} from "@mui/material";
import {theme as defaultTheme} from "../theme";
import {apiOrigin} from "./Session";
import "./appearance.css";

import {appearanceColor, appearanceVariables, fontPath, landingFont, webFontStyle, type Appearance} from './appearanceValues';

const Context = createContext<Appearance>({});
export const useLandingAppearance = () => useContext(Context);
export function useLandingLabel() {
  const {labels} = useLandingAppearance();
  return (key: string, fallback: string) => labels?.[`landing.${key}`]?.trim() || fallback;
}

export function LandingCopy({slot, children}: {slot: string; children: ReactNode}) {
  const {labels} = useLandingAppearance();
  return labels?.[`landing.${slot}`]?.trim() || children;
}

function prepareImage(src: string) {
  return new Promise<void>(resolve => {
    const image = new Image();
    const timeout = window.setTimeout(resolve, 600);
    const done = () => {window.clearTimeout(timeout); resolve();};
    image.onload = done;
    image.onerror = done;
    image.src = src;
  });
}

export function LandingAppearanceProvider({children, initial}: {children: ReactNode; initial?: Appearance}) {
  const [appearance, setAppearance] = useState<Appearance>(initial || {});
  const [dark, setDark] = useState(false);
  const loadedAppearance = useRef(JSON.stringify(initial || {}));
  useEffect(() => {
    const controller = new AbortController();
    let revision = 0;
    const load = () => {
      const current = ++revision;
      return fetch(`${apiOrigin()}/api/panel/public/appearance/`, {
        cache: "no-store", signal: controller.signal,
      }).then(response => response.ok ? response.json() : null).then(async response => {
        if (!response?.data || controller.signal.aborted) return;
        const next = JSON.stringify(response.data);
        if (next === loadedAppearance.current) return;
        const branding = response.data.branding || {};
        await Promise.all([branding.landingLogo || branding.logo, branding.landingMobileLogo, branding.heroImage]
          .filter(Boolean).map(prepareImage));
        if (!controller.signal.aborted && revision === current) {
          loadedAppearance.current = next;
          setAppearance(response.data);
        }
      }).catch(() => {});
    };
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => setDark(media.matches);
    update();
    if (!initial) void load();
    const onStorage = (event: StorageEvent) => {if (event.key === "mlkino:appearance-revision") void load();};
    window.addEventListener("focus", load);
    window.addEventListener("storage", onStorage);
    media.addEventListener("change", update);
    return () => {
      controller.abort();
      window.removeEventListener("focus", load);
      window.removeEventListener("storage", onStorage);
      media.removeEventListener("change", update);
    };
  }, [initial]);
  const colors = appearance.theme;
  const mode = colors?.mode === "dark" || colors?.mode === "system" && dark ? "dark" : "light";
  const color = (key: string) => appearanceColor(appearance, key);
  const font = landingFont(appearance);
  const customFont = appearance.typography?.family === "custom" ? fontPath(appearance.typography.customFont) : undefined;
  const landingTheme = useMemo(() => {
    const main = color("primary");
    return createTheme(defaultTheme, {typography: {fontFamily: font}, palette: {
      mode,
      primary: {...(main ? {main, light: main, dark: main} : {}), contrastText: color("buttonText") || "#ffffff"},
      ...(color("secondary") ? {secondary: {main: color("secondary")}} : {}),
      ...(color("info") ? {info: {main: color("info")}} : {}),
      ...(color("success") ? {success: {main: color("success")}} : {}),
      ...(color("warning") ? {warning: {main: color("warning")}} : {}),
      ...(color("error") ? {error: {main: color("error")}} : {}),
      background: {default: color("background") || (mode === "dark" ? "#111827" : defaultTheme.palette.background.default),
        paper: color("paper") || (mode === "dark" ? "#1e293b" : defaultTheme.palette.background.paper)},
      text: {primary: color("text") || (mode === "dark" ? "#f1f5f9" : defaultTheme.palette.text.primary),
        secondary: color("textSecondary") || (mode === "dark" ? "#b9c9e6" : defaultTheme.palette.text.secondary)},
      divider: color("divider") || (mode === "dark" ? "#334155" : defaultTheme.palette.divider),
    }});
    // Colors are derived solely from the fetched palette.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colors, mode, font]);
  useLayoutEffect(() => {
    const root = document.documentElement;
    const values = appearanceVariables(appearance);
    for (const [key, value] of Object.entries(values)) {
      if (value !== undefined) root.style.setProperty(`--mlkino-${key}`, String(value));
      root.toggleAttribute(`data-mlkino-${key}`, value !== undefined);
    }
    const favicon = appearance.branding?.favicon;
    const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    const original = icon?.getAttribute("href");
    if (favicon && icon) icon.href = favicon;
    return () => {
      if (favicon && icon && original) icon.setAttribute("href", original);
      for (const key of Object.keys(values)) {
        root.style.removeProperty(`--mlkino-${key}`);
        root.removeAttribute(`data-mlkino-${key}`);
      }
    };
  // Appearance supplies all input for the CSS variables.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appearance, font]);
  return <Context.Provider value={appearance}>{customFont && <style>{webFontStyle(customFont)}</style>}<ThemeProvider theme={landingTheme}><CssBaseline/>{children}</ThemeProvider></Context.Provider>;
}
