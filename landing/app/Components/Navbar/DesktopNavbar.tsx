"use client";
import {useLandingAppearance, useLandingLabel} from "../../Core/Appearance";
import {useLandingSession} from "../../Core/Session";
import {propertySubmissionUrls} from "../../Core/submissionAccess";
import PersonOutlineRounded from "@mui/icons-material/PersonOutlineRounded";

import { useContext, useEffect, useState } from "react";
import DownloadRounded from "@mui/icons-material/DownloadRounded";
import {PwaInstallContext} from "../PwaInstallContext";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Drawer, IconButton } from "@mui/material";
import MenuRounded from "@mui/icons-material/MenuRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import NotificationsNoneRounded from "@mui/icons-material/NotificationsNoneRounded";
import ChatBubbleOutlineRounded from "@mui/icons-material/ChatBubbleOutlineRounded";
import KeyboardArrowDownRounded from "@mui/icons-material/KeyboardArrowDownRounded";
import AddRounded from "@mui/icons-material/AddRounded";
import FavoriteBorderRounded from "@mui/icons-material/FavoriteBorderRounded";
import LocationPickerModal, { type LocationValue } from "../ChooseCity/LocationPickerModal";
import { CITY_BY_ID, PROVINCE_BY_ID } from "@/app/data/iran/geography";
import { isNavActive, PANEL_REMINDERS_URL } from "./nav-items";
import SubmitMenu from "./SubmitMenu";
import styles from "./navbar.module.css";

const links = [
  { href: "/", label: "صفحه اصلی" },
  { href: "/files", label: "فایل‌های ملکی" },
  { href: "/requests", label: "درخواست‌های ملکی" },
  { href: "/vip", label: "فایل‌های ویژه" },
  { href: "/search", label: "جستجوی پیشرفته" },
  { href: "/saved", label: "علاقه‌مندی‌ها" },
];

export default function DesktopNavbar() {
  const install = useContext(PwaInstallContext);
  const appearance = useLandingAppearance();
  const labelFor = useLandingLabel();
  const desktopLogo = appearance.branding?.landingLogo || appearance.branding?.logo || "/images/melkino.webp";
  const mobileLogo = appearance.branding?.landingMobileLogo || appearance.branding?.mobileLogo || desktopLogo;
  const brandName = appearance.brand_name || "ملکینو";
  const panelChatHref = `${propertySubmissionUrls().panel}/chats`;
  const navLabel = (href: string, fallback: string) => labelFor(`nav.${href === panelChatHref ? "support" : href.startsWith("https") ? (href.endsWith("support") ? "support" : "profile") : href.slice(1) || "home"}`, fallback);
  const pathname = usePathname();
  const {user,loading}=useLandingSession();
  const [cityOpen, setCityOpen] = useState(false);
  const [location, setLocation] = useState<LocationValue>({allIran:false,cities:[],provinces:[]});
  const count = location.cities.length + location.provinces.length;
  const cityLabel = location.allIran ? "ایران" : count === 0 ? labelFor("nav.city", "انتخاب شهر") : count === 1
    ? CITY_BY_ID.get(location.cities[0])?.name || PROVINCE_BY_ID.get(location.provinces[0])?.name || "منطقه منتخب"
    : `${count.toLocaleString("fa-IR")} منطقه`;
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [submitMenu, setSubmitMenu] = useState<{element: HTMLElement; pathname: string} | null>(null);
  const submitAnchor = submitMenu?.pathname === pathname ? submitMenu.element : null;
  useEffect(() => {
    const close = () => setSubmitMenu(null);
    const breakpoint = window.matchMedia("(min-width: 1100px)");
    breakpoint.addEventListener("change", close);
    window.addEventListener("popstate", close);
    return () => {breakpoint.removeEventListener("change", close); window.removeEventListener("popstate", close);};
  }, []);
  return <>
    <header className={`landing-config-header ${styles.header} ${pathname === "/search" ? styles.searchHeader : ""}`}>
      <div className={styles.shell}>
        <IconButton className={styles.menuButton} aria-label="باز کردن منوی اصلی" aria-expanded={drawerOpen} aria-controls={drawerOpen ? "main-navigation-drawer" : undefined} onClick={() => setDrawerOpen(true)}><MenuRounded /></IconButton>
        <Link href="/" className={styles.brand} aria-label={brandName + "، صفحه اصلی"}><picture><source media="(max-width: 1099px)" srcSet={mobileLogo}/>
          <img src={desktopLogo} alt="" width={54} height={54}/></picture><strong>{brandName}</strong></Link>
        <button type="button" className={styles.cityButton} onClick={() => setCityOpen(true)} aria-label="انتخاب شهر"><span>{cityLabel}</span><KeyboardArrowDownRounded /></button>
        <nav className={styles.desktopLinks} aria-label="منوی اصلی سایت">{links.map(({ href, label }) => <Link key={href} href={href} className={href === "/saved" ? styles.savedLink : undefined} aria-current={isNavActive(pathname, href) ? "page" : undefined}>{href === "/saved" && <FavoriteBorderRounded />}{navLabel(href, label)}</Link>)}</nav>
        <div className={styles.actions}>
          {install.available && <button type="button" className={`${styles.iconLink} ${styles.installButton}`} aria-label="نصب برنامه" title="نصب برنامه" onClick={install.show}><DownloadRounded /></button>}
          <button type="button" id="header-submit-trigger" className={styles.submitDesktop} onClick={event => setSubmitMenu({element: event.currentTarget, pathname})} aria-haspopup="menu" aria-busy={loading || undefined} aria-expanded={Boolean(submitAnchor)} aria-controls={submitAnchor ? "header-submit-menu" : undefined}><span className={styles.submitDesktopIcon}><AddRounded /></span>{labelFor("nav.submitDesktop", "ثبت ملک / درخواست")}<KeyboardArrowDownRounded className={styles.submitChevron}/></button>
          <a href={panelChatHref} className={styles.iconLink} aria-label="چت و تماس"><ChatBubbleOutlineRounded /></a>
          <a href={PANEL_REMINDERS_URL} className={styles.iconLink} aria-label="یادآوری‌ها"><NotificationsNoneRounded /><span className={styles.notificationDot} /></a>
          <Link href="https://mlkino.com/panel" className={styles.account} aria-label="ملکینوی من">{user?.avatar?<img src={user.avatar} alt="عکس پروفایل" width={38} height={38} style={{borderRadius:"50%",objectFit:"cover"}}/>:<PersonOutlineRounded />}<span><strong>{labelFor("nav.profile", "ملکینوی من")}</strong><small>{cityLabel}</small></span><KeyboardArrowDownRounded /></Link>
        </div>
      </div>
    </header>
    <Drawer anchor="right" open={drawerOpen} onClose={() => setDrawerOpen(false)} slotProps={{ paper: { sx: { width: 320, maxWidth: "calc(100vw - 32px)", bgcolor:"#f9f9ff" } } }}>
      <div id="main-navigation-drawer" className={`landing-config-drawer ${styles.drawer}`}>
        <div className={styles.drawerTitle}><strong>{labelFor("nav.drawer", "منوی ملکینو")}</strong><IconButton aria-label="بستن منو" onClick={() => setDrawerOpen(false)}><CloseRounded /></IconButton></div>
        <nav aria-label="منوی اصلی موبایل">{[...links, {href:panelChatHref,label:"چت و تماس"}, {href:"https://mlkino.com/panel",label:"ملکینوی من"}].map(({ href, label }) => {const NavigationLink = href === panelChatHref ? "a" : Link; return <NavigationLink key={href} href={href} className={href === "/saved" ? styles.savedLink : undefined} onClick={() => setDrawerOpen(false)} aria-current={isNavActive(pathname, href) ? "page" : undefined}>{href === "/saved" && <FavoriteBorderRounded />}{navLabel(href, label)}</NavigationLink>;})}</nav>
        {install.available && <button type="button" className={styles.installMenuButton} onClick={() => {setDrawerOpen(false); install.show();}}><DownloadRounded />نصب برنامه</button>}
      </div>
    </Drawer>
    <LocationPickerModal open={cityOpen} onClose={() => setCityOpen(false)} value={location} onApply={setLocation} />
    <SubmitMenu id="header-submit-menu" triggerId="header-submit-trigger" anchorEl={submitAnchor} onClose={() => setSubmitMenu(null)} />
  </>;
}
