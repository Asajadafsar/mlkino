import type {CSSProperties} from "react";

export type Appearance = {
  brand_name?: string;
  branding?: Record<string, string>;
  labels?: Record<string, string>;
  theme?: Record<string, string>;
  typography?: {family?: string; customFont?: string; body?: number; heading?: number; menu?: number};
  features?: Record<string, boolean>;
};

export function fontPath(value?: string) {
  return value && /^\/media\/panel-settings\/fonts\/[a-f0-9]{32}\.woff2?$/.test(value) ? value : undefined;
}

export function landingFont(appearance: Appearance) {
  const family = appearance.typography?.family;
  if (family === "custom" && fontPath(appearance.typography?.customFont)) return "MLKinoWeb, Vazirmatn, Arial, sans-serif";
  if (family === "samim") return "Samim, Tahoma, sans-serif";
  if (family === "system") return "system-ui, Tahoma, sans-serif";
  return "Vazirmatn, Arial, sans-serif";
}

export function appearanceColor(appearance: Appearance, name: string) {
  const value = appearance.theme?.[name];
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : undefined;
}

export function appearanceVariables(appearance: Appearance) {
  const scale = (value?: number) => value && value >= 80 && value <= 140 ? value / 100 : 1;
  const color = (key: string) => appearanceColor(appearance, key);
  return {
    font: landingFont(appearance), "body-scale": scale(appearance.typography?.body),
    "heading-scale": scale(appearance.typography?.heading), "menu-scale": scale(appearance.typography?.menu),
    "header-bg": color("headerBackground"), "header-text": color("headerText"),
    "hero-bg": color("heroBackground"), "hero-text": color("heroText"), "sidebar-bg": color("sidebarBackground"),
    "sidebar-text": color("sidebarText"), "sidebar-active": color("sidebarActive"), accent: color("primary"),
    "button-text": color("buttonText"), surface: color("paper"), text: color("text"), divider: color("divider"),
  };
}

export function rootAppearance(appearance: Appearance) {
  const entries = Object.entries(appearanceVariables(appearance)).filter(([, value]) => value !== undefined);
  return {
    style: Object.fromEntries(entries.map(([name, value]) => [`--mlkino-${name}`, value])) as CSSProperties,
    attributes: Object.fromEntries(entries.map(([name]) => [`data-mlkino-${name}`, ""])),
  };
}

export function webFontStyle(path: string) {
  return `@font-face{font-family:MLKinoWeb;src:url("${path}") format("${path.endsWith('.woff2') ? 'woff2' : 'woff'}");font-style:normal;font-weight:100 900;font-display:swap}`;
}
