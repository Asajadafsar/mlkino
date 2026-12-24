import {detectInstallDevice, type InstallDevice} from "./pwaInstall.ts";

export type InstallChoice = {outcome: "accepted" | "dismissed"};
export type InstallPrompt = Event & {
  prompt: () => Promise<InstallChoice | void>;
  userChoice?: Promise<InstallChoice>;
};
export type InstallOfferState = {open: boolean; available: boolean; device: InstallDevice; guide: boolean};
export const DISMISSED_UNTIL = "mlkino:pwa-dismissed-until";
export const REMIND_AFTER = 7 * 24 * 60 * 60 * 1000;

/** Installation cannot be reliably detected from an ordinary iOS browser tab. */
export function startInstallOffer(win: Window, onChange: (state: InstallOfferState) => void,
  onPrompt: (prompt: InstallPrompt | null) => void) {
  const {document, navigator} = win;
  const display = win.matchMedia("(display-mode: standalone), (display-mode: minimal-ui)");
  const standalone = () => display.matches || Boolean((navigator as Navigator & {standalone?: boolean}).standalone);
  const device = detectInstallDevice(navigator.userAgent, navigator.platform, navigator.maxTouchPoints);
  let installed = false;
  let open = false;
  let guide = device === "ios";
  let dismissedUntil = 0;
  let timer: number | undefined;
  let destroyed = false;
  const available = () => !installed && !standalone();
  const notify = () => {if (!destroyed) onChange({open, available: available(), device, guide});};
  const stopTimer = () => {win.clearTimeout(timer); timer = undefined;};
  const cooldown = () => {
    let stored = 0;
    try {stored = Number(win.localStorage.getItem(DISMISSED_UNTIL));} catch { /* Storage is optional. */ }
    return Math.max(dismissedUntil, Number.isFinite(stored) ? stored : 0);
  };
  function show() {
    stopTimer();
    if (!available()) return;
    guide = device === "ios";
    open = true;
    notify();
  }
  function schedule() {
    stopTimer();
    if (!available()) open = false;
    notify();
    if (!available() || open || document.visibilityState === "hidden") return;
    // No extra delay after hydration. Recheck at expiry, including long-lived tabs.
    timer = win.setTimeout(() => {
      timer = undefined;
      if (!available() || document.visibilityState === "hidden") return;
      if (cooldown() > Date.now()) schedule();
      else show();
    }, Math.min(Math.max(0, cooldown() - Date.now()), 2_147_483_647));
  }
  function dismiss() {
    dismissedUntil = Date.now() + REMIND_AFTER;
    try {win.localStorage.setItem(DISMISSED_UNTIL, String(dismissedUntil));} catch { /* Keep the decision in memory. */ }
    open = false;
    schedule();
  }
  const onInstalled = () => {
    installed = true;
    onPrompt(null);
    dismiss();
  };
  const onBeforeInstall = (event: Event) => {
    event.preventDefault();
    if (standalone()) return;
    installed = false;
    onPrompt(event as InstallPrompt);
    schedule();
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key !== DISMISSED_UNTIL && event.key !== null) return;
    dismissedUntil = 0;
    if (cooldown() > Date.now()) open = false;
    schedule();
  };
  // Old flags recorded mere display or an installation that may since have been removed.
  // Only an explicit decision gets a persistent, expiring cooldown now.
  try {win.localStorage.removeItem("mlkino:pwa-installed");} catch { /* Storage is optional. */ }
  try {win.sessionStorage.removeItem("mlkino:pwa-offer-shown");} catch { /* Storage is optional. */ }
  if (typeof display.addEventListener === "function") display.addEventListener("change", schedule);
  else display.addListener(schedule);
  win.addEventListener("beforeinstallprompt", onBeforeInstall);
  win.addEventListener("appinstalled", onInstalled);
  win.addEventListener("storage", onStorage);
  win.addEventListener("focus", schedule);
  win.addEventListener("pageshow", schedule);
  document.addEventListener("visibilitychange", schedule);
  schedule();
  return {
    show, dismiss,
    destroy() {
      destroyed = true;
      stopTimer();
      if (typeof display.removeEventListener === "function") display.removeEventListener("change", schedule);
      else display.removeListener(schedule);
      win.removeEventListener("beforeinstallprompt", onBeforeInstall);
      win.removeEventListener("appinstalled", onInstalled);
      win.removeEventListener("storage", onStorage);
      win.removeEventListener("focus", schedule);
      win.removeEventListener("pageshow", schedule);
      document.removeEventListener("visibilitychange", schedule);
    },
  };
}
