import type {MetadataRoute} from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "ملکینو",
    short_name: "ملکینو",
    lang: "fa",
    dir: "rtl",
    start_url: "/",
    scope: "/",
    display: "standalone",
    theme_color: "#102a57",
    background_color: "#f5f7fb",
    icons: [192, 512].flatMap(size => (["any", "maskable"] as const).map(purpose => ({
      src: `/pwa/icon-${size}.png`, sizes: `${size}x${size}`, type: "image/png", purpose,
    }))),
    shortcuts: [{name: "فایل‌های ملکی", url: "/files"}, {name: "درخواست‌های ملکی", url: "/requests"}, {name: "پنل کاربری", url: "/panel/"}],
  };
}
