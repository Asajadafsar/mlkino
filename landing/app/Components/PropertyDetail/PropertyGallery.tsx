"use client";

import { useState } from "react";
import { Dialog, IconButton } from "@mui/material";
import FavoriteBorderRounded from "@mui/icons-material/FavoriteBorderRounded";
import FavoriteRounded from "@mui/icons-material/FavoriteRounded";
import ShareOutlined from "@mui/icons-material/ShareOutlined";
import FullscreenRounded from "@mui/icons-material/FullscreenRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import ChevronLeftRounded from "@mui/icons-material/ChevronLeftRounded";
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded";
import PhotoLibraryOutlined from "@mui/icons-material/PhotoLibraryOutlined";
import WorkspacePremiumOutlined from "@mui/icons-material/WorkspacePremiumOutlined";
import dynamic from "next/dynamic";
import {responsiveImage, thumbnailImage, type ImageVariants} from "@/app/Core/responsiveImages";
import styles from "./detail.module.css";

const GallerySlides = dynamic(() => import("./GallerySlides"), {
  ssr: false,
  loading: () => <p role="status">در حال بارگذاری گالری</p>,
});

export default function PropertyGallery({ images = [], variants, title = "تصاویر ملک", featured = false, favorite = false, favoriteDisabled = false, onFavorite, onShare }: { images?: string[]; variants?: ImageVariants; title?: string; featured?: boolean; favorite?: boolean; favoriteDisabled?: boolean; onFavorite?: () => void; onShare?: () => void }) {
  const [active, setActive] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const photos = images;
  const current = Math.max(0, Math.min(active, photos.length - 1));
  const go = (direction: number) => setActive(index => (index + direction + photos.length) % photos.length);

  return <div className={styles.gallery}>
    <div className={styles.galleryStage}>
      {photos.length ? <button type="button" className={styles.galleryImage} onClick={() => setFullscreen(true)} aria-label="باز کردن گالری تمام‌صفحه"><img {...responsiveImage(photos[current], "(max-width: 899px) 100vw, 750px", variants)} alt={`${title}؛ تصویر ${(current + 1).toLocaleString("fa-IR")}`} fetchPriority="high" decoding="async" /></button> : <div className={styles.galleryEmpty}><PhotoLibraryOutlined /><p>تصویری برای این ملک ثبت نشده است</p><span>مشخصات و موقعیت ملک را در ادامه بررسی کنید.</span></div>}
      {featured && <span className={styles.vipBadge}><WorkspacePremiumOutlined /> فایل ویژه</span>}
      <div className={styles.galleryTools}>
        <button type="button" disabled={favoriteDisabled} aria-label={favorite ? "حذف از علاقه‌مندی‌ها" : "افزودن به علاقه‌مندی‌ها"} aria-pressed={favorite} onClick={onFavorite}>{favorite ? <FavoriteRounded /> : <FavoriteBorderRounded />}</button>
        <button type="button" aria-label="اشتراک‌گذاری فایل" onClick={onShare}><ShareOutlined /></button>
        {photos.length > 0 && <button type="button" aria-label="گالری تمام‌صفحه" onClick={() => setFullscreen(true)}><FullscreenRounded /></button>}
      </div>
      {photos.length > 1 && <><button type="button" className={`${styles.galleryArrow} ${styles.galleryPrevious}`} aria-label="تصویر قبلی" onClick={() => go(-1)}><ChevronLeftRounded /></button>
      <button type="button" className={`${styles.galleryArrow} ${styles.galleryNext}`} aria-label="تصویر بعدی" onClick={() => go(1)}><ChevronRightRounded /></button></>}
      {photos.length > 0 && <span className={styles.imageCounter} aria-live="polite"><PhotoLibraryOutlined /><b>{(current + 1).toLocaleString("fa-IR")} / {photos.length.toLocaleString("fa-IR")}</b></span>}
    </div>
    {photos.length > 1 && <div className={styles.thumbnails} aria-label="تصاویر گالری">{photos.map((src, index) => <button key={`${src}-${index}`} type="button" aria-label={`نمایش تصویر ${(index + 1).toLocaleString("fa-IR")}`} aria-pressed={current === index} onClick={() => setActive(index)}><img src={thumbnailImage(src, variants)} alt="" loading="lazy" decoding="async" /></button>)}</div>}
    <Dialog open={fullscreen} onClose={() => setFullscreen(false)} fullScreen slotProps={{paper:{sx:{bgcolor:"#060c1d",color:"white"}}}}>
      <div className={styles.lightboxHeader}><p>{title}</p><IconButton aria-label="بستن گالری" onClick={() => setFullscreen(false)} sx={{color:"white"}}><CloseRounded /></IconButton></div>
      {fullscreen && <GallerySlides photos={photos} title={title} initial={current} onSlide={setActive}/>}
      <p className={styles.lightboxHint}>برای جابه‌جایی بکشید یا از کلیدهای جهت‌دار استفاده کنید؛ برای بزرگ‌نمایی دوبار لمس کنید.</p>
    </Dialog>
  </div>;
}
