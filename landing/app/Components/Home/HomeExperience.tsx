"use client";

import {useLandingAppearance, useLandingLabel} from "@/app/Core/Appearance";
import { useId, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Swiper, SwiperSlide } from "swiper/react";
import { A11y, FreeMode, Mousewheel, Navigation } from "swiper/modules";
import WorkspacePremiumOutlined from "@mui/icons-material/WorkspacePremiumOutlined";
import ApartmentOutlined from "@mui/icons-material/ApartmentOutlined";
import AssignmentOutlined from "@mui/icons-material/AssignmentOutlined";
import ArrowBackRounded from "@mui/icons-material/ArrowBackRounded";
import ChevronLeftRounded from "@mui/icons-material/ChevronLeftRounded";
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded";
import SearchRounded from "@mui/icons-material/SearchRounded";
import TuneRounded from "@mui/icons-material/TuneRounded";
import {usePublicFiles} from "@/app/Core/usePublicFiles";
import { formatNumber } from "../Card/cardFileUtils";
import InfiniteListingFeed from "../Card/InfiniteListingFeed";
import MapPreview from "./MapPreview";
import LoadingView from "@/app/LoadingView";
import {InputBase, Stack} from "@mui/material";
import { CATEGORIES } from "./categories";
import styles from "./home.module.css";
import "swiper/css";
import "swiper/css/a11y";
import "swiper/css/free-mode";

function requestBudget(value: number) {
  return value >= 1_000_000_000 ? `${formatNumber(value / 1_000_000_000)} میلیارد` : `${formatNumber(value / 1_000_000)} میلیون`;
}

const SECTIONS = [
  { key: "vip", label: "فایل‌های ویژه", Icon: WorkspacePremiumOutlined },
  { key: "files", label: "فایل‌های ملکی", Icon: ApartmentOutlined },
  { key: "requests", label: "درخواست‌های ملکی", Icon: AssignmentOutlined },
];

export default function HomeExperience() {
  const router = useRouter();
  const categoryNavigationId = useId();
  const categorySliderId = `category-slides-${categoryNavigationId}`;
  const appearance = useLandingAppearance();
  const labelFor = useLandingLabel();
  const hero = appearance.branding?.heroImage;
  const brand = appearance.brand_name || "ملکینو";
  const [query, setQuery] = useState("");
  const [active, setActive] = useState("files");
  const requests = usePublicFiles("page_size=12", "request");

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const search = query.trim();
    if (search) router.push(`/files?${new URLSearchParams({q: search})}`);
  }

  return <div className={styles.page}>
    <section className={styles.hero} aria-label={labelFor("home.title", brand + "، مدیریت هوشمند املاک")}>
      <picture aria-hidden="true">
        {!hero && <source media="(max-width: 899px)" srcSet="/images/properties/hero-small.webp"/>}
        <img className={styles.heroImage} src={hero || "/images/properties/hero.webp"} alt="" fetchPriority="high" decoding="async" width={1600} height={900}/>
      </picture>
      <div className={styles.heroCopy}><h1>{appearance.labels?.["landing.home.title"] || <><span>{brand}</span>، مدیریت هوشمند املاک</>}</h1><p>{labelFor("home.subtitle", "خرید، فروش، رهن و اجاره ملک در سراسر کشور")}</p></div>
    </section>
    <section className={styles.homeSearch} aria-label="جستجوی ملک">
      <form className={styles.searchForm} role="search" aria-label="جستجوی فایل‌های ملکی" onSubmit={submitSearch}>
        <InputBase className={styles.searchInput} type="search" name="q" fullWidth slotProps={{input: {"aria-label": "جستجوی ملک"}}} placeholder="جستجوی ملک، شهر یا محله…" value={query} onChange={event => setQuery(event.target.value)} />
        <button type="submit" aria-label="جستجو" disabled={!query.trim()}><SearchRounded /></button>
      </form>
      <Link href="/search" className={styles.advancedSearch}><TuneRounded /><span>سرچ پیشرفته</span></Link>
    </section>

    <Stack direction="row" sx={{gap: 1, flexWrap: "wrap", mb: 2}}><MapPreview/></Stack>

    <section className={styles.categories} aria-label={labelFor("home.categories", "دسته‌بندی‌های ملک")}>
      <Swiper
        className={styles.categorySlider}
        dir="rtl"
        modules={[A11y, FreeMode, Mousewheel, Navigation]}
        slidesPerView="auto"
        spaceBetween={10}
        breakpoints={{600: {spaceBetween: 12}, 1200: {spaceBetween: 18, slidesPerView: CATEGORIES.length}}}
        freeMode
        grabCursor
        watchOverflow
        mousewheel={{forceToAxis: true, releaseOnEdges: true}}
        navigation={{
          prevEl: `[data-category-prev="${categoryNavigationId}"]`,
          nextEl: `[data-category-next="${categoryNavigationId}"]`,
          addIcons: false,
          disabledClass: styles.categoryNavDisabled,
          lockClass: styles.categoryNavLocked,
        }}
        a11y={{id: categorySliderId, itemRoleDescriptionMessage: "دسته‌بندی", slideLabelMessage: "{{index}} از {{slidesLength}}", prevSlideMessage: "دسته‌بندی قبلی", nextSlideMessage: "دسته‌بندی بعدی"}}
      >
        {CATEGORIES.map(({label,Icon},i) => <SwiperSlide key={label} className={styles.categorySlide}><Link href={`/files?propertyType=${encodeURIComponent(label)}`} data-land={label === "زمین" || undefined} className={`${styles.category} ${i === 0 ? styles.activeCategory : ""}`}><Icon /><span>{label}</span></Link></SwiperSlide>)}
      </Swiper>
      <button type="button" className={`${styles.categoryNav} ${styles.categoryPrev}`} data-category-prev={categoryNavigationId} aria-label="دسته‌بندی قبلی" aria-controls={categorySliderId}><ChevronRightRounded /></button>
      <button type="button" className={`${styles.categoryNav} ${styles.categoryNext}`} data-category-next={categoryNavigationId} aria-label="دسته‌بندی بعدی" aria-controls={categorySliderId}><ChevronLeftRounded /></button>
    </section>

    <div className={styles.sectionTabs} role="group" aria-label="فایل‌ها و درخواست‌ها">{SECTIONS.map(({key,label,Icon}) => <button type="button" key={key} aria-pressed={active === key} onClick={() => setActive(key)}><Icon /><span>{labelFor(`nav.${key}`, label)}</span></button>)}</div>

    <div className={styles.sections}>
      <section className={`${styles.panel} ${styles.featuredPanel}`} data-active={active === "vip"} aria-label="فایل‌های ویژه">
        <h2><WorkspacePremiumOutlined />{labelFor("nav.vip", "فایل‌های ویژه")}</h2>
        {active === "vip" && <InfiniteListingFeed featured label="فهرست پیمایشی فایل‌های ویژه"/>}
        <Link className={styles.viewAll} href="/vip">مشاهده همه فایل‌های ویژه <ArrowBackRounded /></Link>
      </section>
      <section className={styles.panel} data-active={active === "files"} aria-label="فایل‌های ملکی">
        <h2><ApartmentOutlined />{labelFor("home.latestFiles", "فایل‌های ملکی")}</h2>
        {active === "files" && <InfiniteListingFeed label="فهرست پیمایشی فایل‌های ملکی"/>}
        <Link className={styles.viewAll} href="/files">مشاهده همه فایل‌های ملکی <ArrowBackRounded /></Link>
      </section>
      <section className={`${styles.panel} ${styles.requestsPanel}`} data-active={active === "requests"} aria-label="درخواست‌های ملکی">
        <h2><AssignmentOutlined />{labelFor("home.latestRequests", "درخواست‌های ملکی")}</h2>
        <div className={styles.requests}>{requests?.data?.items.map(item => <Link key={item.id} href={`/requests/${item.id}`} className={styles.request}><AssignmentOutlined /><div><h3>درخواست {["خرید", "فروش"].includes(item.contractType) ? "خرید" : "رهن"} {item.propertyType}</h3><p>{item.city} · {Array.isArray(item.neighborhood) ? item.neighborhood[0] : item.neighborhood}</p></div><span>تا {requestBudget(["خرید", "فروش"].includes(item.contractType) ? item.totalPriceTo || item.totalPrice : item.mortgagePriceTo || item.mortgagePrice)}</span></Link>)}</div>
        {!requests?.data?.items.length && (requests ? <p role="status">{requests.error || "درخواست منتشرشده‌ای موجود نیست."}</p> : <LoadingView compact/>)}
        <Link className={styles.viewAll} href="/requests">مشاهده همه درخواست‌ها <ArrowBackRounded /></Link>
      </section>
    </div>
    <Link className={styles.allCategories} href="/categories">مشاهده همه دسته‌بندی‌ها <ArrowBackRounded /></Link>
  </div>;
}
