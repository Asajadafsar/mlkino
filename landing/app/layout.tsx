import type { Metadata, Viewport } from "next";
import "leaflet/dist/leaflet.css";
import "./globals.css";
import { AppRouterCacheProvider } from "@mui/material-nextjs/v15-appRouter";
import { Box } from "@mui/material";
import { cacheRtlOptions } from "./theme";
import {rootAppearance, fontPath, type Appearance} from "./Core/appearanceValues";
import {LandingAppearanceProvider} from "./Core/Appearance";
import OperationFeedback from "./Core/OperationFeedback";
import Navbar from "./Components/Navbar/Navbar";
import {LandingSessionProvider} from "./Core/Session";
import {LandingFavoritesProvider} from "./Core/Favorites";
import PwaInstall from "./Components/PwaInstall";

export const metadata: Metadata = {
  title: "ملکینو",
  description: "سایت خرید و فروش آنلاین ملک",
  icons: {apple: "/pwa/icon-192.png"},
  appleWebApp: {capable: true, title: "ملکینو"},
};

export const viewport: Viewport = {themeColor: "#102a57"};

// All landing routes share the same public appearance. Coalesce concurrent
// renders and keep the result briefly without caching the page or user state.
let appearanceCache: {data: Appearance; expires: number} | undefined;
let appearanceRequest: Promise<Appearance | undefined> | undefined;

function getAppearance() {
  if (appearanceCache && appearanceCache.expires > Date.now()) return Promise.resolve(appearanceCache.data);
  appearanceRequest ??= fetchAppearance().then(data => {
    if (data) appearanceCache = {data, expires: Date.now() + 2000};
    return data;
  }).finally(() => {appearanceRequest = undefined;});
  return appearanceRequest;
}

async function fetchAppearance(): Promise<Appearance | undefined> {
  const origin = process.env.MLKINO_INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL ||
    (process.env.NODE_ENV === "development" ? "http://localhost:8000" : "https://mlkino.com");
  try {
    const response = await fetch(new URL("/api/panel/public/appearance/", origin), {
      cache: "no-store", signal: AbortSignal.timeout(1800),
    });
    if (response.ok) return (await response.json()).data;
  } catch {
    // The client can retrieve appearance after a temporary API failure.
  }
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const appearance = await getAppearance();
  const root = rootAppearance(appearance || {});
  const font = appearance?.typography?.family === "custom" ? fontPath(appearance.typography.customFont) : undefined;
  return (
    <html lang="fa" dir="rtl" style={root.style} {...root.attributes}>
      <head>{font && <link rel="preload" href={font} as="font" type={font.endsWith(".woff2") ? "font/woff2" : "font/woff"} crossOrigin="anonymous"/>}</head>
      <body style={{ margin: 0 }}>
        <AppRouterCacheProvider options={cacheRtlOptions}>
          <LandingAppearanceProvider initial={appearance}>

            <LandingSessionProvider>
            <OperationFeedback/>
            <PwaInstall>
            <Box
              sx={{
                display: "flex",
                flexDirection: "column",
                minHeight: "100vh",
              }}
            >
              <Navbar />

              <LandingFavoritesProvider>
              <Box component="main" sx={{ flexGrow: 1, pb: { xs: "calc(104px + env(safe-area-inset-bottom))", lg: 0 }, "&:has([data-detail-page])": { pb: 0 } }}>
                {children}
              </Box>
              </LandingFavoritesProvider>

            </Box>
            </PwaInstall>
            </LandingSessionProvider>
          </LandingAppearanceProvider>
        </AppRouterCacheProvider>
      </body>
    </html>
  );
}
