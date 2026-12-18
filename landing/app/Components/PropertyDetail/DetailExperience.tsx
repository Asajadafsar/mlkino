"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Avatar, Dialog, IconButton, Snackbar, TextField, useMediaQuery } from "@mui/material";
import LocationOnOutlined from "@mui/icons-material/LocationOnOutlined";
import WorkspacePremiumOutlined from "@mui/icons-material/WorkspacePremiumOutlined";
import CalendarMonthOutlined from "@mui/icons-material/CalendarMonthOutlined";
import BedOutlined from "@mui/icons-material/BedOutlined";
import DirectionsCarOutlined from "@mui/icons-material/DirectionsCarOutlined";
import ElevatorOutlined from "@mui/icons-material/ElevatorOutlined";
import OpenInFullRounded from "@mui/icons-material/OpenInFullRounded";
import InfoOutlined from "@mui/icons-material/InfoOutlined";
import DiamondOutlined from "@mui/icons-material/DiamondOutlined";
import DescriptionOutlined from "@mui/icons-material/DescriptionOutlined";
import ChatOutlined from "@mui/icons-material/ChatOutlined";
import ThreeSixtyRounded from "@mui/icons-material/ThreeSixtyRounded";
import ContentCopyOutlined from "@mui/icons-material/ContentCopyOutlined";
import CloseRounded from "@mui/icons-material/CloseRounded";
import ApartmentOutlined from "@mui/icons-material/ApartmentOutlined";
import BalconyOutlined from "@mui/icons-material/BalconyOutlined";
import Inventory2Outlined from "@mui/icons-material/Inventory2Outlined";
import ChevronLeftRounded from "@mui/icons-material/ChevronLeftRounded";
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded";
import AssignmentOutlined from "@mui/icons-material/AssignmentOutlined";
import HandshakeOutlined from "@mui/icons-material/HandshakeOutlined";
import VerifiedUserOutlined from "@mui/icons-material/VerifiedUserOutlined";
import LinkRounded from "@mui/icons-material/LinkRounded";
import type { PropertyType } from "@/app/Core/types";
import { propertyTitle } from "@/app/Core/listings";
import {usePublicFiles} from "@/app/Core/usePublicFiles";
import { formatNumber, getDisplayArea } from "../Card/cardFileUtils";
import ListingCard from "../Card/ListingCard";
import VisitRequestModal from "../Card/VisitRequestModal";
import VirtualTourModal from "../Card/VirtualTourModal";
import PublicMap, {type MapPoint} from "../PublicMap";
import {apiOrigin} from "@/app/Core/Session";
import PropertyGallery from "./PropertyGallery";
import ExpertContact from "../ExpertContact";
import {useFileFavorite} from "@/app/Core/Favorites";
import styles from "./detail.module.css";

const PANEL_CHAT_URL = "https://mlkino.com/panel/chats";

const technicalLabels: Record<string, string> = {
  landArea: "متراژ زمین", buildingArea: "متراژ سازه مسکونی", buildingAge: "قدمت بنا",
  waterHours: "سهم آب (ساعت)", waterMinutes: "سهم آب (دقیقه)", utilities: "انشعابات",
  hasPermit: "مجوز", pool: "استخر", structureType: "نوع سازه", renovated: "بازسازی",
  density: "تراکم", parking: "پارکینگ", storage: "انباری", terrace: "بهارخواب یا تراس",
  frontage: "بر ملک", completionCertificate: "پایان کار", passageWidth: "عرض گذر",
  balcony: "بالکن", commercialUse: "کاربری تجاری", unitCount: "تعداد واحد",
  unitsPerFloor: "تعداد واحد در طبقه", utilityType: "نوع انشعابات", violationsPaid: "پرداخت عدم خلاف",
  ceilingHeight: "ارتفاع سقف", electricityType: "نوع برق", permitType: "نوع مجوز",
  builderType: "نوع سازنده", deliveryDate: "زمان تحویل",
  priceMode: "شیوه قیمت‌گذاری",
};

function technicalSpecs(details?: Record<string, unknown>) {
  const fields = Object.entries(technicalLabels).flatMap(([key, label]) => {
    const value = details?.[key];
    if (typeof value === "boolean") return [[label, value ? "بله" : "خیر"]];
    if (typeof value === "number") return [[label, formatNumber(value)]];
    if (typeof value === "string" && value) return [[label, key === "priceMode" && value === "total" ? "قیمت کل" : key === "priceMode" && value === "floor" ? "به تفکیک طبقه" : value]];
    if (Array.isArray(value) && value.length) return [[label, value.join("، ")]];
    return [];
  });
  if (Array.isArray(details?.unitAreas)) {
    for (const group of details.unitAreas) {
      if (group?.area && group.count) fields.push([`واحدهای ${formatNumber(group.area)} متری`, formatNumber(group.count)]);
    }
  }
  if (Array.isArray(details?.floorPrices)) {
    details.floorPrices.forEach((price, index) => {
      if (price) fields.push([`قیمت طبقهٔ ${formatNumber(index + 1)}`, `${formatNumber(price)} تومان`]);
    });
  }
  return fields;
}

function range(from?: number, to?: number, unit = "") {
  const lower = typeof from === "number" && Number.isFinite(from) ? from : undefined;
  const upper = typeof to === "number" && Number.isFinite(to) ? to : undefined;
  if (lower === undefined && upper === undefined) return "تعیین نشده";
  const max = Math.max(lower ?? 0, upper ?? 0);
  const scale = unit.startsWith("تومان") && max >= 1_000_000_000 ? 1_000_000_000 : unit.startsWith("تومان") && max >= 1_000_000 ? 1_000_000 : 1;
  const suffix = scale === 1_000_000_000 ? `میلیارد ${unit}` : scale === 1_000_000 ? `میلیون ${unit}` : unit;
  if (lower !== undefined && upper !== undefined && lower !== upper) return `${formatNumber(lower / scale)} تا ${formatNumber(upper / scale)} ${suffix}`;
  return `${upper === undefined ? "از " : lower === undefined ? "تا " : ""}${formatNumber((lower ?? upper ?? 0) / scale)} ${suffix}`;
}

function DetailSection({ id, label, icon, children, hint, desktop, expanded, onExpandedChange }: { id: string; label: string; icon: ReactNode; children: ReactNode; hint?: string; desktop: boolean; expanded: string[]; onExpandedChange: (id: string, open: boolean) => void }) {
  return <details id={`detail-${id}`} className={styles.section} open={desktop || expanded.includes(id)} onToggle={event => { if (!desktop) onExpandedChange(id, event.currentTarget.open); }}>
    <summary>{icon}<span>{label}</span><ChevronLeftRounded /></summary>
    <div className={styles.sectionBody}><div className={styles.sectionHeading}><h2>{icon}{label}</h2>{hint && <p>{hint}</p>}</div>{children}</div>
  </details>;
}

function Specifications({ rows }: { rows: (string | number | undefined)[][] }) {
  const visible = rows.filter(([, value]) => value !== undefined && value !== "" && value !== "—" && value !== "-");
  return <dl className={styles.specs}>{visible.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

export default function DetailExperience({ data, mode = "file" }: { data: PropertyType; mode?: "file" | "request" }) {
  const isRequest = mode === "request";
  const desktop = useMediaQuery("(min-width: 900px)");
  const {saved: favorite, disabled: favoriteDisabled, toggle: toggleFavorite} = useFileFavorite(data.id);
  const [visitOpen, setVisitOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [messageOpen, setMessageOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [copyFallback, setCopyFallback] = useState("");
  const [expanded, setExpanded] = useState<string[]>(["general", "description"]);
  const [tab, setTab] = useState("general");
  const [relatedIndex, setRelatedIndex] = useState(0);
  const relatedRef = useRef<HTMLDivElement>(null);
  const neighborhood = Array.isArray(data.neighborhood) ? data.neighborhood.join("، ") : data.neighborhood;
  const district = Array.isArray(data.district) ? data.district.join("، ") : data.district;
  const title = isRequest ? data.title || `درخواست ${data.contractType} ${data.propertyType}` : propertyTitle(data);
  const chatEnabled = isRequest || data.allowOnlineChat !== false;
  const name = data.advisorName || "مسئول پرونده";
  const catalog = usePublicFiles(new URLSearchParams({propertyType: data.propertyType, page_size: "5"}).toString());
  const related = (catalog?.data?.items || []).filter(item => item.id !== data.id).slice(0, 4);
  const photos = data.images.filter((image): image is string => typeof image === "string");
  const mapAddress = (data.address && data.address.startsWith(data.city)) ? data.address : [data.city, district, neighborhood, !isRequest && data.address].filter(Boolean).join("، ");
  const [detailPoint, setDetailPoint] = useState<MapPoint>();
  const latitude = Number(data.latitude), longitude = Number(data.longitude);
  const exact = Number.isFinite(latitude) && latitude >= 23 && latitude <= 42 &&
    Number.isFinite(longitude) && longitude >= 42 && longitude <= 65;
  const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(exact ? `${latitude},${longitude}` : mapAddress)}`;
  useEffect(() => {
    if (exact || !data.city) return;
    const controller = new AbortController();
    const params = new URLSearchParams({level: "city", province: data.province || "", city: data.city});
    fetch(apiOrigin() + "/api/panel/public/locations/?" + params, {signal: controller.signal}).then(response => {
      if (!response.ok) return null;
      return response.json();
    }).then(response => {
      const row = response?.data?.results?.find((city: {name: string}) => city.name === data.city);
      if (!controller.signal.aborted && row?.latitude && row?.longitude) {
        setDetailPoint({title: "مرکز تقریبی شهر " + data.city, latitude: Number(row.latitude), longitude: Number(row.longitude)});
      }
    }).catch(() => {});
    return () => controller.abort();
  }, [data.city, data.province, exact]);
  const points = useMemo(() => exact ? [{title: "محدودهٔ ملک", latitude, longitude}] : detailPoint ? [detailPoint] : [],
    [exact, latitude, longitude, detailPoint]);
  const isRental = ["رهن و اجاره", "اجاره", "رهن", "رهن کامل"].includes(data.contractType);
  const filePrice = isRental ? data.mortgagePrice || data.rent : data.totalPrice;
  const price = isRequest ? (isRental ? range(data.mortgagePriceFrom, data.mortgagePriceTo, "تومان") : range(data.totalPriceFrom, data.totalPriceTo, "تومان")) : filePrice > 0 || isRental && data.monthlyRent > 0 ? `${formatNumber(filePrice)} تومان` : "تعیین نشده";
  const monthlyPrice = isRequest ? (data.monthlyRentFrom != null || data.monthlyRentTo != null ? range(data.monthlyRentFrom, data.monthlyRentTo, "تومان") : "") : (data.monthlyRent > 0 ? `${formatNumber(data.monthlyRent)} تومان` : "");
  const hasTour = !isRequest && Object.values(data.virtualTourUrl || {}).some(value => value?.trim());

  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); setNotice("کپی شد"); } catch { setCopyFallback(text); }
  }
  async function share() {
    try { if (navigator.share) await navigator.share({title, url:window.location.href}); else await copy(window.location.href); } catch (error) { if (!(error instanceof DOMException && error.name === "AbortError")) setCopyFallback(window.location.href); }
  }
  function navigateSection(id: string) {
    setTab(id);
    setExpanded(current => current.includes(id) ? current : [...current,id]);
    window.requestAnimationFrame(() => document.getElementById(`detail-${id}`)?.scrollIntoView({behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",block:"start"}));
  }
  const sectionOptions = { desktop, expanded, onExpandedChange: (id: string, open: boolean) => setExpanded(current => open ? current.includes(id) ? current : [...current,id] : current.includes(id) ? current.filter(key => key !== id) : current) };
  const addressView = (showMap: boolean) => <div className={styles.addressView}>
    {showMap && points.length > 0 && <div className={styles.locationMap}><PublicMap points={points} height="240px"/></div>}
    <Specifications rows={[["استان", data.province], ["شهر", data.city], [isRequest ? "مناطق درخواستی" : "منطقه", district || undefined], [isRequest ? "محله‌های درخواستی" : "محله", neighborhood || undefined]]} />
    <p>{mapAddress || "موقعیت ثبت نشده است."}{mapAddress && <button type="button" aria-label="کپی آدرس" onClick={() => copy(mapAddress)}><ContentCopyOutlined /></button>}</p>
    {!isRequest && !data.address && <p className={styles.locationHint}>برای دریافت آدرس دقیق و هماهنگی بازدید، با کارشناس در ارتباط باشید.</p>}
    {mapAddress && <a className={styles.mapLink} href={mapUrl} target="_blank" rel="noreferrer"><LocationOnOutlined />مشاهده روی نقشه<ChevronLeftRounded /></a>}
  </div>;

  const specs = isRequest ? [
    ["نوع ملک",data.propertyType],["نوع درخواست",data.contractType],["محدوده متراژ",range(data.areaFrom,data.areaTo,"متر مربع")],["تعداد خواب",data.roomCount ? `${formatNumber(data.roomCount)} خواب` : ""],["طبقات موردنظر",data.floorPreferences?.join("، ")],["محدوده طبقات",data.totalFloorFrom || data.totalFloorTo ? range(data.totalFloorFrom,data.totalFloorTo,"طبقه") : ""],["شرایط",data.mortgageTerms || data.budgetType],
  ] : [
    ["نوع ملک",data.propertyType],["نوع معامله",data.contractType],["متراژ",getDisplayArea(data)],["تعداد خواب",data.roomCount ? formatNumber(data.roomCount) : ""],["طبقات ساختمان",data.totalFloor ? formatNumber(data.totalFloor) : ""],...(data.floor == null ? [] : [["طبقه", `${formatNumber(data.floor)}${data.totalFloor ? ` از ${formatNumber(data.totalFloor)}` : ""}`]]),...(data.landUse ? [["کاربری زمین",data.landUse]] : []),["سال ساخت",data.buildYear],["وضعیت اشغال",data.occupancyStatus],["جهت ملک",data.direction],["نوع سند",data.documentTypeOther || data.documentType],["قیمت هر متر",data.pricePerMeter > 0 ? `${formatNumber(data.pricePerMeter)} تومان` : ""],
  ];
  const buildingSpecs = [["کف‌پوش",data.flooring],["نمای ساختمان",data.facade],["سرمایش",data.cooling],["گرمایش",data.heating],["حمام",data.bathroom],["شارژ ماهانه",data.monthlyCharge], ...technicalSpecs(data.technical)].filter(([, value]) => value && !["—", "-"].includes(value));
  const sections = [
    {id:"general",label:isRequest ? "مشخصات درخواست" : "مشخصات ملک"},
    ...(buildingSpecs.length ? [{id:"technical",label:"جزئیات فنی"}] : []),
    {id:"description",label:"توضیحات"},
    {id:"amenities",label:isRequest ? "نیازمندی‌ها" : "امکانات"},
    {id:"address",label:isRequest ? "محدوده درخواستی" : "موقعیت"},
  ];
  const metrics = isRequest ? [
    {Icon:OpenInFullRounded,value:data.areaFrom || data.areaTo ? range(data.areaFrom,data.areaTo).trim() : "",label:"متر مربع"},
    {Icon:BedOutlined,value:data.roomCount ? formatNumber(data.roomCount) : "",label:"خواب"},
    {Icon:ApartmentOutlined,value:data.propertyType,label:"نوع ملک"},
    {Icon:LocationOnOutlined,value:data.city,label:"شهر"},
    {Icon:AssignmentOutlined,value:data.contractType,label:"درخواست"},
  ] : [
    {Icon:OpenInFullRounded,value:data.area ? formatNumber(data.area) : "",label:"متر مربع"},
    {Icon:BedOutlined,value:data.roomCount ? formatNumber(data.roomCount) : "",label:"خواب"},
    {Icon:DirectionsCarOutlined,value:data.amenities.includes("پارکینگ") ? "دارد" : "",label:"پارکینگ"},
    {Icon:ElevatorOutlined,value:data.amenities.includes("آسانسور") ? "دارد" : "",label:"آسانسور"},
    {Icon:CalendarMonthOutlined,value:data.buildYear || "—",label:"سال ساخت"},
  ];

  useEffect(() => {
    const observer = new IntersectionObserver(entries => {
      const visible = entries.filter(entry => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (visible[0]) setTab(visible[0].target.id.replace("detail-", ""));
    }, {rootMargin: "-80px 0px -55% 0px", threshold: 0});
    document.querySelectorAll("[data-detail-page] details[id]").forEach(section => observer.observe(section));
    return () => observer.disconnect();
  }, [data.id]);

  const primaryAction = <button type="button" className={styles.goldButton} onClick={() => isRequest ? setMessageOpen(true) : setVisitOpen(true)}>
    {isRequest ? <HandshakeOutlined /> : <CalendarMonthOutlined />}{isRequest ? "من ملک مناسب دارم" : "درخواست بازدید"}
  </button>;

  return <div className={styles.page} data-detail-page>
    <nav className={styles.breadcrumb} aria-label="مسیر صفحه">
      <Link href="/">خانه</Link><ChevronLeftRounded />
      <Link href={isRequest ? "/requests" : "/files"}>{isRequest ? "درخواست‌های ملکی" : "فایل‌های ملکی"}</Link>
      <ChevronLeftRounded /><span aria-current="page">جزئیات {isRequest ? "درخواست" : "ملک"}</span>
    </nav>
    <header className={styles.pageHeading}>
      <div>
        <div className={styles.headingMeta}>
          <span className={data.featured && !isRequest ? styles.featuredBadge : styles.summaryBadge}>
            {isRequest ? <AssignmentOutlined /> : data.featured ? <WorkspacePremiumOutlined /> : <ApartmentOutlined />}
            {isRequest ? "درخواست ملک" : data.featured ? "فایل ویژه" : "فایل ملکی"}
          </span>
          <span>{data.contractType} · {data.propertyType}</span><span>کد {formatNumber(data.id)}</span>
        </div>
        <h1>{title}</h1>
        <p className={styles.location}><LocationOnOutlined />{mapAddress || "موقعیت ثبت نشده است"}</p>
      </div>
      {isRequest && <button className={styles.shareButton} type="button" onClick={share}><LinkRounded />اشتراک درخواست</button>}
    </header>

    <div className={styles.overview}>
      <div className={styles.galleryColumn}>
        {isRequest ? <section className={styles.requestVisual} aria-label="خلاصه نیاز متقاضی">
          <div className={styles.requestIntro}><span><AssignmentOutlined /></span><div><p>آنچه متقاضی جستجو می‌کند</p><h2>{data.propertyType} برای {data.contractType}</h2></div></div>
          <dl className={styles.requestNeeds}>
            <div><dt><LocationOnOutlined />محدوده موردنظر</dt><dd>{[data.city, neighborhood || district].filter(Boolean).join("، ") || "تعیین نشده"}</dd></div>
            <div><dt><OpenInFullRounded />متراژ موردنظر</dt><dd>{range(data.areaFrom, data.areaTo, "متر مربع")}</dd></div>
            <div><dt><ApartmentOutlined />طبقات موردنظر</dt><dd>{data.floorPreferences?.join("، ") || "تعیین نشده"}</dd></div>
          </dl>
          <button type="button" className={styles.textLink} onClick={() => navigateSection("amenities")}>بررسی همه نیازمندی‌ها<ChevronLeftRounded /></button>
        </section> : <PropertyGallery images={photos} variants={data.image_variants} title={title} featured={data.featured} favorite={favorite} favoriteDisabled={favoriteDisabled} onFavorite={() => void toggleFavorite()} onShare={share} />}
      </div>
      <section className={styles.summary} aria-label="خلاصه مشخصات">
        <p className={styles.eyebrow}>{isRequest ? "بودجه و مشخصات موردنظر" : "ملک در یک نگاه"}</p>
        <div className={styles.price}><span>{isRental ? isRequest ? "بودجه ودیعه" : "رهن / ودیعه" : isRequest ? "بودجه خرید" : "قیمت کل"}</span><strong>{price}</strong></div>
        {monthlyPrice && <div className={styles.monthlyPrice}><span>اجاره ماهانه</span><strong>{monthlyPrice}</strong></div>}
        <div className={styles.metrics}>{metrics.filter(({value}) => value && value !== "—" && value !== "0").map(({Icon,value,label}) => <div key={label}><Icon /><div><strong>{value}</strong><span>{label}</span></div></div>)}</div>
        <div className={styles.primaryActions}>{primaryAction}<a className={styles.textLink} href="#detail-contact">ارتباط با {isRequest ? "مسئول پرونده" : "کارشناس"}<ChevronLeftRounded /></a></div>
      </section>
    </div>

    <div className={styles.layout}>
      <div className={styles.information}>
        <nav className={styles.detailTabs} aria-label="بخش‌های جزئیات">
          {sections.map(item => <button type="button" key={item.id} aria-current={tab === item.id ? "location" : undefined} onClick={() => navigateSection(item.id)}>{item.label}</button>)}
        </nav>
        <div className={styles.detailGrid}>
          <DetailSection {...sectionOptions} id="general" label={isRequest ? "مشخصات درخواست" : "مشخصات ملک"} hint="اطلاعات اصلی برای بررسی و مقایسه" icon={<InfoOutlined />}><Specifications rows={specs} /></DetailSection>
          {buildingSpecs.length > 0 && <DetailSection {...sectionOptions} id="technical" label="جزئیات فنی و ساختمان" icon={<ApartmentOutlined />}><Specifications rows={buildingSpecs} /></DetailSection>}
          <DetailSection {...sectionOptions} id="description" label="توضیحات" icon={<DescriptionOutlined />}><p className={styles.description}>{data.description || "توضیحی برای این مورد ثبت نشده است."}</p></DetailSection>
          <DetailSection {...sectionOptions} id="amenities" label={isRequest ? "امکانات موردنیاز" : "امکانات و ویژگی‌ها"} icon={<DiamondOutlined />}>
            {data.amenities.length ? <div className={styles.amenities}>{data.amenities.map(amenity => {
              const Icon = amenity === "پارکینگ" ? DirectionsCarOutlined : amenity === "آسانسور" ? ElevatorOutlined : amenity === "بالکن" ? BalconyOutlined : amenity === "انباری" ? Inventory2Outlined : VerifiedUserOutlined;
              return <span key={amenity}><Icon />{amenity}</span>;
            })}</div> : <p className={styles.emptyText}>{isRequest ? "امکانات خاصی برای این درخواست تعیین نشده است." : "امکانات دیگری ثبت نشده است."}</p>}
          </DetailSection>
          <DetailSection {...sectionOptions} id="address" label={isRequest ? "محدوده درخواستی" : "موقعیت ملک"} icon={<LocationOnOutlined />}>{addressView(desktop || expanded.includes("address"))}</DetailSection>
          {!isRequest && (hasTour || data.externalLinks?.virtualTour || data.externalLinks?.other) && <section className={styles.mediaSection} aria-label="تور مجازی و رسانه‌های ملک">
            <div><h2><ThreeSixtyRounded />ملک را بیشتر ببینید</h2><p>تصاویر و اطلاعات بیشتر در پیوندهای ثبت‌شده این ملک</p></div>
            <div className={styles.mediaActions}>
              {hasTour && <button type="button" className={styles.softButton} onClick={() => setTourOpen(true)}>رسانه‌های ملک<ChevronLeftRounded /></button>}
              {data.externalLinks?.virtualTour && <a className={styles.softButton} href={data.externalLinks.virtualTour} target="_blank" rel="noreferrer">تور مجازی<ChevronLeftRounded /></a>}
              {data.externalLinks?.other && <a className={styles.softButton} href={data.externalLinks.other} target="_blank" rel="noreferrer">پیوند تکمیلی<ChevronLeftRounded /></a>}
            </div>
          </section>}
        </div>
      </div>
      <aside className={styles.sidebar} aria-label="ارتباط با کارشناس">
        <section id="detail-contact" className={styles.advisor}>
          <p className={styles.eyebrow}>{isRequest ? "برای معرفی ملک مناسب" : "برای اطلاعات بیشتر و هماهنگی"}</p>
          <div className={styles.advisorHeading}><Avatar src={data.advisorAvatar || undefined} alt={name} className={styles.advisorAvatar}>{name.trim().charAt(0)}</Avatar><div><h2>{name}</h2><p>{data.advisorRole === "agency" ? "دفتر املاک مسئول" : isRequest ? "مسئول انتشار درخواست" : "کارشناس املاک"}</p></div></div>
          <div className={styles.advisorOffice}><ApartmentOutlined /><div><span>{data.advisorRole === "agency" ? "نام املاک" : "املاک محل فعالیت"}</span><strong>{data.agencyName || "نام املاک ثبت نشده است"}</strong></div></div>
          <div className={styles.advisorMeta}><span>کد {isRequest ? "درخواست" : "فایل"}</span><span>{formatNumber(data.id)}</span></div>
          <div className={styles.advisorActions}><ExpertContact propertyId={data.id} label={isRequest ? "تماس با مسئول پرونده" : "تماس با کارشناس"} className={styles.blueButton} /></div>
          {chatEnabled && <a className={styles.softButton} href={PANEL_CHAT_URL}><ChatOutlined />گفتگو در ملکینو</a>}
          {!isRequest && data.advisorId && <a className={styles.profileLink} href={`${process.env.NEXT_PUBLIC_PANEL_URL || "https://mlkino.com/panel"}/expert-profile/${data.advisorId}`}>مشاهده پروفایل کارشناس<ChevronLeftRounded /></a>}
        </section>
        <div className={styles.helpCard}><InfoOutlined /><p>{isRequest ? "ملکی متناسب با این درخواست دارید؟ مشخصات آن را با مسئول پرونده در میان بگذارید." : "پیش از بازدید، زمان مناسب را انتخاب کنید تا هماهنگی با کارشناس انجام شود."}</p></div>
      </aside>
    </div>
    <div className={styles.mobileActions} aria-label="اقدامات سریع">
      {primaryAction}<ExpertContact propertyId={data.id} label={isRequest ? "تماس با مسئول پرونده" : "تماس با کارشناس"} className={styles.blueButton} />
    </div>

    {related.length > 0 && <section className={styles.related} aria-label={isRequest ? "فایل‌های پیشنهادی" : "ملک‌های مشابه"}>
      <div className={styles.relatedHeading}><h2><ApartmentOutlined />{isRequest ? "فایل‌هایی برای بررسی" : "ملک‌های مشابه"}</h2><div><button type="button" aria-label="ملک مشابه قبلی" onClick={() => relatedRef.current?.scrollBy({left:relatedRef.current.clientWidth + 16,behavior:"smooth"})}><ChevronRightRounded /></button><button type="button" aria-label="ملک مشابه بعدی" onClick={() => relatedRef.current?.scrollBy({left:-(relatedRef.current.clientWidth + 16),behavior:"smooth"})}><ChevronLeftRounded /></button></div></div>
      <div className={styles.relatedCards} ref={relatedRef} onScroll={event => {const container=event.currentTarget;const width=container.firstElementChild?.getBoundingClientRect().width || container.clientWidth;setRelatedIndex(Math.round(Math.abs(container.scrollLeft)/(width+16)));}}>{related.map(item => <ListingCard key={item.id} data={item} variant="related" />)}</div>
      <div className={styles.relatedDots}>{related.map((item,index) => <button key={item.id} type="button" aria-label={`نمایش ملک مشابه ${index+1}`} aria-pressed={relatedIndex === index} onClick={() => {const container=relatedRef.current;if(container){const width=container.firstElementChild?.getBoundingClientRect().width || container.clientWidth;container.scrollTo({left:-index*(width+16),behavior:"smooth"});}}} />)}</div>
    </section>}
    <VisitRequestModal key={visitOpen ? "open" : "closed"} open={visitOpen} onClose={() => setVisitOpen(false)} property={data} />
    <VirtualTourModal open={tourOpen} onClose={() => setTourOpen(false)} links={data.virtualTourUrl} />
    <Dialog open={isRequest && messageOpen} onClose={() => setMessageOpen(false)} fullWidth maxWidth="sm" slotProps={{paper:{sx:{borderRadius:5}}}}><div className={styles.messageDialog}><div><h2>معرفی ملک به مسئول پرونده</h2><IconButton aria-label="بستن گفتگو" onClick={() => setMessageOpen(false)}><CloseRounded /></IconButton></div><p>{title}</p><TextField className={styles.dialogField} id="detail-message" label="متن پیام" fullWidth multiline minRows={4} maxRows={8} value={message} onChange={event => setMessage(event.target.value)} placeholder="مشخصات ملک مناسب را بنویسید…" helperText={`${message.length.toLocaleString("fa-IR")} / ۱۰۰۰`} slotProps={{inputLabel:{shrink:true},htmlInput:{maxLength:1000}}} /><button type="button" className={styles.softButton} disabled={!message.trim()} onClick={() => copy(message)}><ContentCopyOutlined />کپی متن پیام</button><a className={styles.blueButton} href={PANEL_CHAT_URL}><ChatOutlined />ادامه گفتگو در پنل ملکینو</a></div></Dialog>
    <Dialog open={Boolean(copyFallback)} onClose={() => setCopyFallback("")} maxWidth="sm" fullWidth slotProps={{paper:{sx:{borderRadius:5}}}}><div className={styles.messageDialog}><div><h2>کپی اطلاعات</h2><IconButton aria-label="بستن اشتراک‌گذاری" onClick={() => setCopyFallback("")}><CloseRounded /></IconButton></div><TextField className={styles.dialogField} label="اطلاعات قابل کپی" fullWidth value={copyFallback} onFocus={event => {if (event.target instanceof HTMLInputElement) event.target.select();}} slotProps={{input:{readOnly:true},htmlInput:{"aria-label":"اطلاعات قابل کپی",dir:"auto"}}} /></div></Dialog>
    <Snackbar open={Boolean(notice)} autoHideDuration={2500} onClose={() => setNotice("")} message={notice} />
  </div>;
}
