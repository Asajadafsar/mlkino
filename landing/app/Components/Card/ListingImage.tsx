"use client";

import {useState} from "react";
import PhotoCameraOutlined from "@mui/icons-material/PhotoCameraOutlined";
import {responsiveImage, type ImageVariants} from "@/app/Core/responsiveImages";
import styles from "./listingImage.module.css";

export default function ListingImage({src, alt, sizes, variants}: {src?: string | null; alt: string; sizes: string; variants?: ImageVariants}) {
  const [failedSource, setFailedSource] = useState<string>();
  if (!src || failedSource === src) return <span className={styles.empty} role="img" aria-label="تصویری برای ملک ثبت نشده است"><PhotoCameraOutlined/><span>بدون تصویر</span></span>;
  return <img {...responsiveImage(src, sizes, variants)} alt={alt} loading="lazy" decoding="async" onError={() => setFailedSource(src)}/>;
}
