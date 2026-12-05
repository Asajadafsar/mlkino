"use client";

import {useEffect, useState} from "react";
import {Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography} from "@mui/material";
import InstallMobileOutlined from "@mui/icons-material/InstallMobileOutlined";

type InstallPrompt = Event & {prompt: () => Promise<{outcome: "accepted" | "dismissed"}>};

export default function PwaInstall() {
  const [prompt, setPrompt] = useState<InstallPrompt>();
  const [installed, setInstalled] = useState(false);
  const [help, setHelp] = useState(false);

  useEffect(() => {
    const display = window.matchMedia("(display-mode: standalone)");
    const sync = () => setInstalled(display.matches || Boolean((navigator as Navigator & {standalone?: boolean}).standalone));
    const onPrompt = (event: Event) => {event.preventDefault(); setPrompt(event as InstallPrompt);};
    const onInstalled = () => {setPrompt(undefined); setInstalled(true); setHelp(false);};
    sync();
    display.addEventListener("change", sync);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    if ("serviceWorker" in navigator && window.isSecureContext && process.env.NODE_ENV === "production") {
      void navigator.serviceWorker.register("/pwa-worker.js").catch(() => {});
    }
    return () => {
      display.removeEventListener("change", sync);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed) return null;
  return <>
    <Button startIcon={<InstallMobileOutlined/>} onClick={async () => {
      if (!prompt) {setHelp(true); return;}
      setPrompt(undefined);
      try {await prompt.prompt();} catch {setHelp(true);}
    }}>نصب ملکینو</Button>
    <Dialog open={help} onClose={() => setHelp(false)} maxWidth="xs" fullWidth>
      <DialogTitle>نصب ملکینو</DialogTitle>
      <DialogContent>
        <Typography component="p" sx={{mb: 2}}>در آیفون، سایت را در Safari باز کنید. از دکمهٔ اشتراک‌گذاری، «افزودن به صفحهٔ اصلی» را بزنید.</Typography>
        <Typography>در اندروید و رایانه، از منوی مرورگر گزینهٔ «نصب برنامه» یا «افزودن به صفحهٔ اصلی» را انتخاب کنید.</Typography>
      </DialogContent>
      <DialogActions><Button onClick={() => setHelp(false)}>بستن</Button></DialogActions>
    </Dialog>
  </>;
}
