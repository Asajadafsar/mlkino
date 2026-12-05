import type { Metadata, Viewport } from "next";
import "leaflet/dist/leaflet.css";
import "./globals.css";
import { AppRouterCacheProvider } from "@mui/material-nextjs/v15-appRouter";
import { Box } from "@mui/material";
import { cacheRtlOptions } from "./theme";
import {LandingAppearanceProvider} from "./Core/Appearance";
import Navbar from "./Components/Navbar/Navbar";
import {LandingSessionProvider} from "./Core/Session";

export const metadata: Metadata = {
  title: "ملکینو",
  description: "سایت خرید و فروش آنلاین ملک",
  icons: {apple: "/pwa/icon-192.png"},
  appleWebApp: {capable: true, title: "ملکینو"},
};

export const viewport: Viewport = {themeColor: "#102a57"};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="fa" dir="rtl">
      <body style={{ margin: 0 }}>
        <AppRouterCacheProvider options={cacheRtlOptions}>
          <LandingAppearanceProvider>

            <LandingSessionProvider>
            <Box
              sx={{
                display: "flex",
                flexDirection: "column",
                minHeight: "100vh",
              }}
            >
              <Navbar />

              <Box component="main" sx={{ flexGrow: 1, pb: { xs: "calc(104px + env(safe-area-inset-bottom))", lg: 0 }, "&:has([data-detail-page])": { pb: 0 } }}>
                {children}
              </Box>

            </Box>
            </LandingSessionProvider>
          </LandingAppearanceProvider>
        </AppRouterCacheProvider>
      </body>
    </html>
  );
}