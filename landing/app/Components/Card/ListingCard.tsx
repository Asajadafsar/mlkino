"use client";

import {responsiveImage} from "@/app/Core/responsiveImages";

import { useState } from "react";
import Link from "next/link";
import {useRouter} from "next/navigation";
import FavoriteBorderRounded from "@mui/icons-material/FavoriteBorderRounded";
import FavoriteRounded from "@mui/icons-material/FavoriteRounded";
import WorkspacePremiumOutlined from "@mui/icons-material/WorkspacePremiumOutlined";
import LocationOnOutlined from "@mui/icons-material/LocationOnOutlined";
import BedOutlined from "@mui/icons-material/BedOutlined";
import SquareFootRounded from "@mui/icons-material/SquareFootRounded";
import AssignmentOutlined from "@mui/icons-material/AssignmentOutlined";
import ArrowBackRounded from "@mui/icons-material/ArrowBackRounded";
import CalendarMonthOutlined from "@mui/icons-material/CalendarMonthOutlined";
import type { PropertyType } from "@/app/Core/types";
import { isListingBodyClick, propertyTitle } from "@/app/Core/listings";
import { formatNumber, getPriceInfo, getDisplayArea } from "./cardFileUtils";
import VisitRequestModal from "./VisitRequestModal";
import styles from "./listing.module.css";
import ExpertContact from "../ExpertContact";
import {useFileFavorite} from "@/app/Core/Favorites";

export default function ListingCard({ data, variant = "featured", mode = "file" }: { data: PropertyType; variant?: "featured" | "compact" | "related"; mode?: "file" | "request" }) {
  const router = useRouter();
  const {saved: favorite, disabled: favoriteDisabled, toggle: toggleFavorite} = useFileFavorite(data.id);
  const [visitOpen, setVisitOpen] = useState(false);
  const image = typeof data.images[0] === "string" ? data.images[0] : "/images/properties/apartment.webp";
  const isRequest = mode === "request";
  const href = isRequest ? `/requests/${data.id}` : `/property/${data.id}`;
  const isRent = data.contractType === "رهن و اجاره";
  const requestRange = (from?: number, to?: number, exact?: number) => {
    if (exact) return formatNumber(exact);
    if (from != null && to != null) return `${formatNumber(from)} تا ${formatNumber(to)}`;
    if (from != null) return `از ${formatNumber(from)}`;
    if (to != null) return `تا ${formatNumber(to)}`;
    return "توافقی";
  };
  const requestPrice = isRent ? requestRange(data.mortgagePriceFrom, data.mortgagePriceTo, data.mortgagePrice)
    : requestRange(data.totalPriceFrom, data.totalPriceTo, data.totalPrice);
  const requestMonthlyRent = requestRange(data.monthlyRentFrom, data.monthlyRentTo, data.monthlyRent);
  const title = isRequest ? `درخواست ${isRent ? "رهن و اجاره" : "خرید"} ${data.propertyType}` : propertyTitle(data);

  return <>
    <article className={`${styles.card} ${styles[variant]}`} style={{cursor: "pointer"}}
      onClick={event => {if (isListingBodyClick(event.target)) router.push(href);}}>
      <div className={styles.cover}>
        <Link href={href} aria-label={title}><img {...responsiveImage(image, "(max-width: 600px) 48vw, 320px", data.image_variants)} alt={title} loading="lazy" decoding="async" /></Link>
        {variant !== "compact" && <>
          {(isRequest || data.featured) && <span className={`${styles.badge} ${isRequest ? styles.requestBadge : ""}`}>{isRequest ? <><AssignmentOutlined /> درخواست</> : <><WorkspacePremiumOutlined /> ویژه</>}</span>}
          {!isRequest && <button type="button" className={styles.favorite} disabled={favoriteDisabled} aria-label={favorite ? "حذف از علاقه‌مندی‌ها" : "افزودن به علاقه‌مندی‌ها"} aria-pressed={favorite} onClick={() => void toggleFavorite()}>{favorite ? <FavoriteRounded /> : <FavoriteBorderRounded />}</button>}
        </>}
      </div>
      <div className={styles.content}>
        <Link href={href} className={styles.title}>{title}</Link>
        <p className={styles.location}><LocationOnOutlined />{data.city}، {Array.isArray(data.neighborhood) ? data.neighborhood.join("، ") : data.neighborhood}</p>
        <div className={styles.metrics}><span><SquareFootRounded />{isRequest ? getDisplayArea(data) : `${formatNumber(data.area)} متر`}</span><span><BedOutlined />{formatNumber(data.roomCount)} خواب</span>{variant === "related" && <span>{data.buildYear}</span>}</div>
        <p className={styles.price}>{isRequest && <span>{isRent ? "ودیعه: " : "بودجه: "}</span>}{isRequest ? requestPrice : getPriceInfo(data).value} <span>تومان</span></p>
        {isRequest && isRent && <p className={styles.price}><span>اجاره ماهانه: </span>{requestMonthlyRent} <span>تومان</span></p>}
      </div>
      {variant === "featured" && <div className={styles.actions}>{isRequest ? <Link className={styles.visit} href={href}><ArrowBackRounded /> مشاهده درخواست</Link> : <button type="button" className={styles.visit} onClick={() => setVisitOpen(true)}><CalendarMonthOutlined /> درخواست بازدید</button>}<ExpertContact propertyId={data.id} label="تماس" className={styles.call} /></div>}
    </article>
    {!isRequest && <VisitRequestModal key={visitOpen ? "open" : "closed"} open={visitOpen} onClose={() => setVisitOpen(false)} property={data} />}
  </>;
}
