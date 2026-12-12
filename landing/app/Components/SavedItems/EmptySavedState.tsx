"use client";
import Link from "next/link";
import ApartmentOutlined from "@mui/icons-material/ApartmentOutlined";
import FavoriteRounded from "@mui/icons-material/FavoriteRounded";
import FavoriteBorderRounded from "@mui/icons-material/FavoriteBorderRounded";
import SearchRounded from "@mui/icons-material/SearchRounded";
import ArrowBackRounded from "@mui/icons-material/ArrowBackRounded";
import CollectionsBookmarkOutlined from "@mui/icons-material/CollectionsBookmarkOutlined";
import styles from "./saved.module.css";

const steps = [
  {icon: SearchRounded, title: "ملک دلخواهتان را پیدا کنید", description: "فایل‌ها را با توجه به محله، بودجه و نیازتان بررسی کنید."},
  {icon: FavoriteBorderRounded, title: "روی قلب بزنید", description: "قلب روی کارت یا صفحهٔ ملک را انتخاب کنید تا ذخیره شود."},
  {icon: CollectionsBookmarkOutlined, title: "برای بررسی دوباره برگردید", description: "فایل‌های ذخیره‌شده را همین‌جا ببینید و جزئیاتشان را مرور کنید."},
];

export default function EmptySavedState() {
  return <>
    <section className={styles.empty} aria-labelledby="empty-saved-title">
      <div className={styles.illustration} aria-hidden="true"><div className={styles.illustrationCard}><ApartmentOutlined/><span/><span/></div><span className={styles.floatingHeart}><FavoriteRounded/></span></div>
      <span className={styles.stateEyebrow}>جای انتخاب‌های شما اینجاست</span>
      <h2 id="empty-saved-title">اولین ملک دلخواهتان را ذخیره کنید</h2>
      <p>هنوز فایلی در علاقه‌مندی‌های شما نیست. بین فایل‌های ملکی بگردید و با زدن قلب، گزینه‌های دلخواهتان را برای بررسی بعدی نگه دارید.</p>
      <div className={styles.stateActions}><Link href="/files" className={styles.primaryLink}>مشاهده فایل‌های ملکی<ArrowBackRounded/></Link><Link href="/search" className={styles.secondaryLink}><SearchRounded/>جستجوی پیشرفته</Link></div>
    </section>
    <section className={styles.guide} aria-labelledby="saved-guide-title">
      <div className={styles.sectionHeading}><div><span className={styles.stateEyebrow}>سه قدم تا فهرست دلخواه شما</span><h2 id="saved-guide-title">چطور یک ملک را ذخیره کنم؟</h2></div><FavoriteBorderRounded/></div>
      <ol className={styles.steps}>{steps.map(({icon: Icon, title, description}, index) => <li key={title}><span className={styles.stepIcon}><Icon/></span><span className={styles.stepNumber}>{(index + 1).toLocaleString("fa-IR")}</span><h3>{title}</h3><p>{description}</p></li>)}</ol>
    </section>
  </>;
}
