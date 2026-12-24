"use client";

import {useEffect, useId, useRef, useState, type ReactNode} from "react";
import Image from "next/image";
import {Button, Dialog} from "@mui/material";
import CloseRounded from "@mui/icons-material/CloseRounded";
import DownloadRounded from "@mui/icons-material/DownloadRounded";
import HomeOutlined from "@mui/icons-material/HomeOutlined";
import OpenInNewRounded from "@mui/icons-material/OpenInNewRounded";
import UpdateRounded from "@mui/icons-material/UpdateRounded";
import {useLandingAppearance} from "../Core/Appearance";
import {installGuide} from "./pwaInstall";
import {startInstallOffer, type InstallPrompt, type InstallOfferState} from "./installOffer";
import {PwaInstallContext} from "./PwaInstallContext";
import styles from "./pwaInstall.module.css";

export default function PwaInstall({children}: {children: ReactNode}) {
  const appearance = useLandingAppearance();
  const brand = appearance.brand_name || "ملکینو";
  const logo = appearance.branding?.landingMobileLogo || appearance.branding?.landingLogo || appearance.branding?.logo || "/pwa/icon-192.png";
  const titleId = useId();
  const descriptionId = useId();
  const prompt = useRef<InstallPrompt | null>(null);
  const offer = useRef<ReturnType<typeof startInstallOffer> | null>(null);
  const [state, setState] = useState<InstallOfferState>({open: false, available: false, device: "desktop", guide: false});
  const {open, available, device} = state;
  const [guide, setGuide] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let wasOpen = false;
    const controller = startInstallOffer(window, next => {
      setState(next);
      if (next.open && !wasOpen) {setGuide(next.guide); setError("");}
      wasOpen = next.open;
    }, next => {prompt.current = next;});
    offer.current = controller;
    if ("serviceWorker" in navigator && window.isSecureContext && process.env.NODE_ENV === "production") {
      void navigator.serviceWorker.register("/pwa-worker.js").catch(() => {});
    }
    return () => {
      controller.destroy();
      offer.current = null;
    };
  }, []);

  function dismiss() {
    offer.current?.dismiss();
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
      if (choice?.outcome === "accepted") dismiss();
      else if (choice?.outcome === "dismissed") dismiss();
      else setGuide(true);
    } catch {
      setError("پنجرهٔ نصب باز نشد؛ مراحل زیر را در مرورگر انجام دهید.");
      setGuide(true);
    } finally {setInstalling(false);}
  }

  const instructions = installGuide(device);
  return <PwaInstallContext.Provider value={{available, show: () => offer.current?.show()}}>
    {children}
    <Dialog open={open} onClose={dismiss} maxWidth="xs" fullWidth scroll="paper"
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
        {(!guide || device !== "ios") && <Button className={styles.later} onClick={guide ? () => {setGuide(false); setError("");} : dismiss}>{guide ? "بازگشت" : "فعلاً نه"}</Button>}
      </div>
      <p className={styles.note}>{guide ? instructions.note : "بدون نیاز به فروشگاه برنامه؛ نصب با تأیید شما انجام می‌شود."}</p>
    </div>
  </Dialog>
  </PwaInstallContext.Provider>;
}
