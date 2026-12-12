"use client";

import {useEffect, useId, useRef, useState} from "react";
import Image from "next/image";
import {Button, Dialog} from "@mui/material";
import CloseRounded from "@mui/icons-material/CloseRounded";
import DownloadRounded from "@mui/icons-material/DownloadRounded";
import HomeOutlined from "@mui/icons-material/HomeOutlined";
import OpenInNewRounded from "@mui/icons-material/OpenInNewRounded";
import UpdateRounded from "@mui/icons-material/UpdateRounded";
import {useLandingAppearance} from "../Core/Appearance";
import {detectInstallDevice, installGuide, type InstallDevice} from "./pwaInstall";
import styles from "./pwaInstall.module.css";

type InstallChoice = {outcome: "accepted" | "dismissed"};
type InstallPrompt = Event & {
  prompt: () => Promise<InstallChoice | void>;
  userChoice?: Promise<InstallChoice>;
};

const DISMISSED_UNTIL = "mlkino:pwa-dismissed-until";
const INSTALLED = "mlkino:pwa-installed";
const OFFER_SHOWN = "mlkino:pwa-offer-shown";
const REMIND_AFTER = 7 * 24 * 60 * 60 * 1000;

function readStorage(key: string, session = false) {
  try {return (session ? sessionStorage : localStorage).getItem(key);} catch {return null;}
}

function writeStorage(key: string, value: string, session = false) {
  try {(session ? sessionStorage : localStorage).setItem(key, value);} catch { /* Private browsing can restrict storage. */ }
}

export default function PwaInstall() {
  const appearance = useLandingAppearance();
  const brand = appearance.brand_name || "ملکینو";
  const logo = appearance.branding?.landingMobileLogo || appearance.branding?.landingLogo || appearance.branding?.logo || "/pwa/icon-192.png";
  const titleId = useId();
  const descriptionId = useId();
  const prompt = useRef<InstallPrompt | null>(null);
  const [open, setOpen] = useState(false);
  const [device, setDevice] = useState<InstallDevice>("desktop");
  const [guide, setGuide] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const display = window.matchMedia("(display-mode: standalone), (display-mode: minimal-ui), (display-mode: fullscreen)");
    const standalone = () => display.matches || Boolean((navigator as Navigator & {standalone?: boolean}).standalone);
    let installed = readStorage(INSTALLED) === "1";
    let shown = readStorage(OFFER_SHOWN, true) === "1";
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stopTimer = () => {clearTimeout(timer); timer = undefined;};
    const scheduleOffer = () => {
      if (timer || shown || installed || standalone() || Number(readStorage(DISMISSED_UNTIL)) > Date.now()) return;
      timer = setTimeout(() => {
        timer = undefined;
        if (installed || standalone() || Number(readStorage(DISMISSED_UNTIL)) > Date.now()) return;
        shown = true;
        writeStorage(OFFER_SHOWN, "1", true);
        setDevice(detectInstallDevice(navigator.userAgent, navigator.platform, navigator.maxTouchPoints));
        setOpen(true);
      }, 1500);
    };
    const onInstalled = () => {
      installed = true;
      prompt.current = null;
      stopTimer();
      writeStorage(INSTALLED, "1");
      setOpen(false);
    };
    const syncDisplay = () => {if (standalone()) onInstalled();};
    const onPrompt = (event: Event) => {
      event.preventDefault();
      if (standalone()) return;
      prompt.current = event as InstallPrompt;
      // A fresh browser event also covers an app that has been uninstalled.
      installed = false;
      writeStorage(INSTALLED, "0");
      scheduleOffer();
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === INSTALLED) installed = event.newValue === "1";
      if (installed || Number(readStorage(DISMISSED_UNTIL)) > Date.now()) {
        stopTimer();
        setOpen(false);
      }
    };
    display.addEventListener("change", syncDisplay);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    window.addEventListener("storage", onStorage);
    if (standalone()) {installed = true; writeStorage(INSTALLED, "1");}
    scheduleOffer();
    if ("serviceWorker" in navigator && window.isSecureContext && process.env.NODE_ENV === "production") {
      void navigator.serviceWorker.register("/pwa-worker.js").catch(() => {});
    }
    return () => {
      stopTimer();
      display.removeEventListener("change", syncDisplay);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  function dismiss() {
    writeStorage(DISMISSED_UNTIL, String(Date.now() + REMIND_AFTER));
    setOpen(false);
  }

  async function install() {
    const deferred = prompt.current;
    if (!deferred) {setGuide(true); return;}
    prompt.current = null;
    setInstalling(true);
    setError("");
    try {
      // The browser requires this call within the button's user gesture.
      const result = await deferred.prompt();
      const choice = deferred.userChoice ? await deferred.userChoice : result;
      if (choice?.outcome === "accepted") setOpen(false);
      else if (choice?.outcome === "dismissed") dismiss();
      else setGuide(true);
    } catch {
      setError("پنجرهٔ نصب باز نشد؛ مراحل زیر را در مرورگر انجام دهید.");
      setGuide(true);
    } finally {setInstalling(false);}
  }

  const instructions = installGuide(device);
  return <Dialog open={open} onClose={dismiss} maxWidth="xs" fullWidth scroll="paper"
    aria-labelledby={titleId} aria-describedby={descriptionId}
    slotProps={{paper: {className: styles.dialog}, backdrop: {className: styles.backdrop}}}>
    <div className={styles.content} dir="rtl">
      <button type="button" className={styles.close} aria-label="بستن پیشنهاد نصب" onClick={dismiss}><CloseRounded /></button>
      <div className={styles.appIcon}><Image src={logo} alt="" width={72} height={72} unoptimized/><span><DownloadRounded /></span></div>
      <span className={styles.eyebrow}>نسخهٔ وب‌اپلیکیشن</span>
      <h2 id={titleId}>{guide ? instructions.title : `${brand}، همیشه در دسترس`}</h2>
      <p className={styles.description} id={descriptionId}>{guide ? "با چند قدم ساده، آیکون برنامه را به دستگاهتان اضافه کنید." : `${brand} را روی ${device === "ios" || device === "android" ? "گوشی یا تبلت" : "کامپیوتر"} نصب کنید و دفعهٔ بعد مستقیم وارد شوید.`}</p>
      {guide ? <ol className={styles.steps}>{instructions.steps.map((step, index) => <li key={step.title}><span className={styles.stepNumber}>{(index + 1).toLocaleString("fa-IR")}</span><div><h3>{step.title}</h3><p>{step.description}</p></div></li>)}</ol> : <div className={styles.benefits}>
        <div><HomeOutlined /><span>دسترسی سریع</span></div>
        <div><OpenInNewRounded /><span>پنجرهٔ مستقل</span></div>
        <div><UpdateRounded /><span>فایل‌های به‌روز</span></div>
      </div>}
      {error && <p className={styles.error} role="status">{error}</p>}
      <div className={styles.actions}>
        <Button className={styles.install} variant="contained" disableElevation disabled={installing} onClick={guide ? dismiss : install} startIcon={guide ? undefined : <DownloadRounded />} autoFocus>{guide ? "متوجه شدم" : installing ? "در انتظار تأیید مرورگر…" : `نصب ${brand}`}</Button>
        <Button className={styles.later} onClick={guide ? () => {setGuide(false); setError("");} : dismiss}>{guide ? "بازگشت" : "فعلاً نه"}</Button>
      </div>
      <p className={styles.note}>{guide ? instructions.note : "بدون نیاز به فروشگاه برنامه؛ نصب با تأیید شما انجام می‌شود."}</p>
    </div>
  </Dialog>;
}
