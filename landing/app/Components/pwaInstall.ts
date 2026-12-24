export type InstallDevice = "ios" | "android" | "mac" | "desktop";

export function detectInstallDevice(userAgent: string, platform: string, touchPoints: number): InstallDevice {
  if (/iPad|iPhone|iPod/i.test(userAgent) || platform === "MacIntel" && touchPoints > 1) return "ios";
  if (/Android/i.test(userAgent)) return "android";
  if (/Mac/i.test(platform) && /Safari/i.test(userAgent) && !/Chrome|Chromium|Edg|OPR/i.test(userAgent)) return "mac";
  return "desktop";
}

export function installGuide(device: InstallDevice) {
  if (device === "ios") return {
    title: "نصب روی آیفون و آیپد",
    steps: [
      {title: "صفحه را در Safari باز کنید", description: "اگر در مرورگر دیگری هستید، نشانی همین صفحه را در Safari باز کنید."},
      {title: "اشتراک‌گذاری را بزنید", description: "در Safari، منوی صفحه یا دکمهٔ اشتراک‌گذاری (Share، مربع با فلش رو به بالا) را بزنید."},
      {title: "به صفحهٔ اصلی اضافه کنید", description: "گزینهٔ افزودن به صفحهٔ اصلی (Add to Home Screen) را بزنید؛ اگر آن را نمی‌بینید، بخش Edit Actions را بررسی کنید."},
      {title: "افزودن را تأیید کنید", description: "اگر Open as Web App نمایش داده شد آن را روشن کنید، سپس افزودن (Add) را بزنید."},
    ],
    note: "آیکون برنامه به صفحهٔ اصلی دستگاهتان اضافه می‌شود.",
  };
  if (device === "android") return {
    title: "نصب روی اندروید",
    steps: [
      {title: "منوی مرورگر را باز کنید", description: "در Chrome یا مرورگر پشتیبان نصب، منوی مرورگر (⋮) را بزنید."},
      {title: "گزینهٔ نصب را انتخاب کنید", description: "نصب برنامه (Install app) یا افزودن به صفحهٔ اصلی (Add to Home screen) را بزنید."},
      {title: "نصب را تأیید کنید", description: "در پنجرهٔ مرورگر، نصب (Install) یا افزودن (Add) را انتخاب کنید."},
    ],
    note: "اگر گزینهٔ نصب را نمی‌بینید، این صفحه را در Chrome به‌روز باز کنید.",
  };
  if (device === "mac") return {
    title: "نصب در Safari مک",
    steps: [
      {title: "منوی Safari را باز کنید", description: "از منوی File یا دکمهٔ اشتراک‌گذاری (Share) استفاده کنید."},
      {title: "به Dock اضافه کنید", description: "گزینهٔ افزودن به Dock (Add to Dock) را انتخاب کنید."},
      {title: "افزودن را تأیید کنید", description: "نام برنامه را بررسی کنید و افزودن (Add) را بزنید."},
    ],
    note: "اگر Add to Dock موجود نیست، از Safari به‌روز یا Chrome و Edge استفاده کنید.",
  };
  return {
    title: "نصب روی کامپیوتر",
    steps: [
      {title: "صفحه را در Chrome یا Edge باز کنید", description: "اگر مرورگر فعلی گزینهٔ نصب ندارد، نشانی همین صفحه را در یکی از این مرورگرها باز کنید."},
      {title: "گزینهٔ نصب برنامه را بزنید", description: "در Chrome از منوی Cast, save, and share گزینهٔ Install page as app را بزنید. در Edge از منوی Apps، نصب این سایت به‌عنوان برنامه را انتخاب کنید."},
      {title: "نصب را تأیید کنید", description: "در پنجرهٔ بازشده، نصب (Install) را بزنید تا برنامه به دستگاهتان اضافه شود."},
    ],
    note: "در مرورگرهای پشتیبان، آیکون نصب کنار نوار نشانی هم در دسترس است.",
  };
}
