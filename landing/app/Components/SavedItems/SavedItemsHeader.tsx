"use client";
import Link from "next/link";
import FavoriteRounded from "@mui/icons-material/FavoriteRounded";
import ArrowBackRounded from "@mui/icons-material/ArrowBackRounded";
import ChevronLeftRounded from "@mui/icons-material/ChevronLeftRounded";
import styles from "./saved.module.css";

export default function SavedItemsHeader({count}: {count?: number}) {
  return <>
    <nav className={styles.breadcrumb} aria-label="مسیر صفحه"><Link href="/">صفحه اصلی</Link><ChevronLeftRounded/><span aria-current="page">علاقه‌مندی‌ها</span></nav>
    <header className={styles.hero}>
      <div className={styles.heroCopy}>
        <span className={styles.eyebrow}><FavoriteRounded/> انتخاب‌های شما در ملکینو</span>
        <h1>علاقه‌مندی‌های من</h1>
        <p>ملک‌هایی که پسندیده‌اید، یک‌جا نگه دارید؛ با خیال راحت بررسی کنید و برای انتخاب بعدی برگردید.</p>
        <Link href="/files" className={styles.primaryLink}>کشف فایل‌های ملکی<ArrowBackRounded/></Link>
      </div>
      <div className={styles.heroSummary}>
        <span className={styles.summaryIcon}><FavoriteRounded/></span>
        <div><strong>{count === undefined ? "—" : count.toLocaleString("fa-IR")}</strong><span>فایل ذخیره‌شده</span></div>
        <small>انتخاب‌های دلخواه شما، همیشه در دسترس</small>
      </div>
    </header>
  </>;
}
