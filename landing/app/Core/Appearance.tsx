"use client";

import {createContext, useContext, useEffect, useMemo, useState, type ReactNode} from "react";
import {createTheme, CssBaseline, ThemeProvider} from "@mui/material";
import {theme as defaultTheme} from "../theme";
import {apiOrigin} from "./Session";
import "./appearance.css";

type Appearance = {
  brand_name?: string;
  branding?: Record<string, string>;
  labels?: Record<string, string>;
  theme?: Record<string, string>;
  typography?: {family?: string; body?: number; heading?: number; menu?: number};
};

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

const panelDefaults: Record<string, string> = {
  primary: "#246bfd", secondary: "#faae3a", background: "#f5f7fb", text: "#1e1e1e",
  success: "#2e7d32", warning: "#ed6c02", error: "#b3261e",
};
const sizeScale = (value?: number) => value && value >= 80 && value <= 140 ? value / 100 : 1;

export function LandingAppearanceProvider({children}: {children: ReactNode}) {
  const [appearance, setAppearance] = useState<Appearance>({});
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const load = () => fetch(`${apiOrigin()}/api/panel/public/config/`, {
      cache: "no-store", signal: controller.signal,
    }).then(response => response.ok ? response.json() : null).then(response => {
      if (!controller.signal.aborted && response?.data) setAppearance(response.data);
    }).catch(() => {});
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => setDark(media.matches);
    update();
    void load();
    window.addEventListener("focus", load);
    media.addEventListener("change", update);
    return () => {
      controller.abort();
      window.removeEventListener("focus", load);
      media.removeEventListener("change", update);
    };
  }, []);
  const colors = appearance.theme;
  const mode = colors?.mode === "dark" || colors?.mode === "system" && dark ? "dark" : "light";
  const color = (key: string) => {
    const value = colors?.[key];
    return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) && value.toLowerCase() !== panelDefaults[key]
      ? value : undefined;
  };
  const font = appearance.typography?.family === "samim" ? "Samim, Tahoma, sans-serif"
    : appearance.typography?.family === "system" ? "system-ui, Tahoma, sans-serif" : "Vazirmatn, Arial, sans-serif";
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
  useEffect(() => {
    const root = document.documentElement;
    const values = {
      font, "body-scale": sizeScale(appearance.typography?.body), "heading-scale": sizeScale(appearance.typography?.heading),
      "menu-scale": sizeScale(appearance.typography?.menu), "header-bg": color("headerBackground"),
      "header-text": color("headerText"), "hero-bg": color("heroBackground"), "hero-text": color("heroText"),
      "sidebar-bg": color("sidebarBackground"), "sidebar-text": color("sidebarText"),
      "sidebar-active": color("sidebarActive"), accent: color("primary"), "button-text": color("buttonText"),
      surface: color("paper"), text: color("text"), divider: color("divider"),
    };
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
  return <Context.Provider value={appearance}><ThemeProvider theme={landingTheme}><CssBaseline/>{children}</ThemeProvider></Context.Provider>;
}
