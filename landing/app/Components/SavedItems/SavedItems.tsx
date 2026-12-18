"use client";
import {useEffect, useState} from "react";
import Link from "next/link";
import {IconButton, InputAdornment, InputBase, Pagination, Skeleton} from "@mui/material";
import SearchRounded from "@mui/icons-material/SearchRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import LoginRounded from "@mui/icons-material/LoginRounded";
import ErrorOutlineRounded from "@mui/icons-material/ErrorOutlineRounded";
import FavoriteBorderRounded from "@mui/icons-material/FavoriteBorderRounded";
import ArrowBackRounded from "@mui/icons-material/ArrowBackRounded";
import {apiOrigin, useLandingSession} from "@/app/Core/Session";
import {favoriteLogin, useLandingFavorites} from "@/app/Core/Favorites";
import {toPublicFile} from "@/app/Core/publicFiles";
import type {PropertyType} from "@/app/Core/types";
import CardFile from "../Card/CardFile";
import SavedItemsHeader from "./SavedItemsHeader";
import EmptySavedState from "./EmptySavedState";
import styles from "./saved.module.css";

type SavedState = {key: string; identity: string; items?: PropertyType[]; pages?: number; total?: number; error?: string; login?: boolean};
type Deal = "all" | "sale" | "rent";
const pageSize = 24;
const normalize = (value: string) => value.replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/\u200c/g, " ").trim().toLowerCase();
const matchesDeal = (item: PropertyType, deal: Deal) => deal === "all" || (deal === "rent" ? item.contractType === "رهن و اجاره" : item.contractType.includes("فروش"));

export default function SavedItems() {
  const {user, loading} = useLandingSession();
  const {revision, enabled} = useLandingFavorites();
  const [state, setState] = useState<SavedState>();
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [search, setSearch] = useState("");
  const [deal, setDeal] = useState<Deal>("all");
  const identity = `${user?.id ?? ""}:${page}`;
  const key = `${user?.id ?? ""}:${page}:${revision}:${retry}`;
  useEffect(() => {
    if (!user || !enabled) return;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`${apiOrigin()}/api/panel/workflows/favorites/?kind=file&page=${page}&page_size=${pageSize}`,
          {credentials: "include", signal: controller.signal, cache: "no-store"});
        if (response.status === 401) {
          if (!controller.signal.aborted) setState({key, identity, error: "برای مشاهدهٔ علاقه‌مندی‌ها دوباره وارد حساب شوید.", login: true});
          return;
        }
        if (!response.ok) throw new Error();
        const {data} = await response.json();
        if (!Array.isArray(data?.results) || !Number.isSafeInteger(data.total_results) || data.total_results < 0) throw new Error();
        if (!controller.signal.aborted) {
          const pages = Math.ceil(data.total_results / pageSize);
          if (page > Math.max(1, pages)) {setPage(Math.max(1, pages)); return;}
          setState({key, identity, items: data.results.map((row: {property: Parameters<typeof toPublicFile>[0]}) => toPublicFile(row.property)), pages, total: data.total_results});
        }
      } catch {
        if (!controller.signal.aborted) setState({key, identity, error: "دریافت فایل‌های ذخیره‌شده انجام نشد. لطفاً دوباره تلاش کنید."});
      }
    }
    void load();
    return () => controller.abort();
  }, [user, page, key, identity, enabled]);

  // Keep same-account cards mounted during background refresh so open visit forms survive.
  const current = state?.key === key || (state?.identity === identity && state.items) ? state : undefined;
  const pending = loading || Boolean(user && enabled && !current);
  const rows = current?.items ?? [];
  const shown = rows.filter(item => matchesDeal(item, deal) && normalize([item.title, item.propertyType, item.city, item.neighborhood].flat().filter(Boolean).join(" ")).includes(normalize(search)));
  const filtered = Boolean(search.trim() || deal !== "all");
  const clearFilters = () => {setSearch(""); setDeal("all");};
  let content;
  if (pending) content = <div role="status" aria-label="در حال دریافت علاقه‌مندی‌ها" className={styles.loading}><div className={styles.sectionHeading}><Skeleton width={180} height={36}/><Skeleton width={120} height={28}/></div><div className={styles.grid}>{[0, 1, 2].map(value => <div key={value} className={styles.skeletonCard}><Skeleton variant="rounded" height={210}/><Skeleton width="75%" height={40}/><Skeleton width="55%" height={28}/><Skeleton width="90%" height={52}/></div>)}</div></div>;
  else if (!user) content = <section className={styles.empty}><span className={styles.stateIcon}><LoginRounded/></span><span className={styles.stateEyebrow}>فهرست شخصی شما در ملکینو</span><h2>علاقه‌مندی‌هایتان را همراه داشته باشید</h2><p>وارد حساب شوید تا ملک‌های ذخیره‌شدهٔ خود را ببینید و انتخاب‌های جدیدتان را به این فهرست اضافه کنید.</p><div className={styles.stateActions}><button type="button" className={styles.primaryLink} onClick={favoriteLogin}>ورود به حساب<ArrowBackRounded/></button><Link href="/files" className={styles.secondaryLink}>مشاهده فایل‌ها</Link></div></section>;
  else if (!enabled) content = <section className={styles.empty}><span className={styles.stateIcon}><FavoriteBorderRounded/></span><h2>علاقه‌مندی‌ها موقتاً در دسترس نیست</h2><p>در این فاصله می‌توانید فایل‌های ملکی را بررسی کنید.</p><Link href="/files" className={styles.primaryLink}>مشاهده فایل‌ها<ArrowBackRounded/></Link></section>;
  else if (current?.error) content = <section className={styles.empty} role="alert"><span className={`${styles.stateIcon} ${styles.errorIcon}`}><ErrorOutlineRounded/></span><h2>{current.login ? "دوباره وارد حساب شوید" : "فایل‌ها دریافت نشدند"}</h2><p>{current.error}</p><button type="button" className={styles.primaryLink} onClick={current.login ? favoriteLogin : () => setRetry(value => value + 1)}>{current.login ? "ورود به حساب" : "تلاش مجدد"}<ArrowBackRounded/></button></section>;
  else if (!rows.length) content = <EmptySavedState/>;
  else content = <section className={styles.collection} aria-labelledby="saved-files-title">
    <div className={styles.sectionHeading}><div><h2 id="saved-files-title">فایل‌های ذخیره‌شده</h2><p>جزئیات هر ملک را ببینید؛ برای حذف از فهرست، دوباره روی قلب بزنید.</p></div><span className={styles.resultCount}>{rows.length.toLocaleString("fa-IR")} فایل در این صفحه</span></div>
    <div className={styles.toolbar}>
      <div className={styles.filters} role="group" aria-label="نوع معامله در این صفحه">{([["all", "همه فایل‌ها"], ["sale", "فروش"], ["rent", "رهن و اجاره"]] as const).map(([value, label]) => <button key={value} type="button" aria-pressed={deal === value} onClick={() => setDeal(value)}>{label}<span>{rows.filter(item => matchesDeal(item, value)).length.toLocaleString("fa-IR")}</span></button>)}</div>
      <InputBase className={styles.search} type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="جستجو در فایل‌های این صفحه" slotProps={{input: {"aria-label": "جستجو در فایل‌های این صفحه"}}}
        startAdornment={<InputAdornment position="start"><SearchRounded/></InputAdornment>}
        endAdornment={search ? <InputAdornment position="end"><IconButton size="small" aria-label="پاک کردن جستجو" onClick={() => setSearch("")}><CloseRounded/></IconButton></InputAdornment> : undefined}/>
    </div>
    {!shown.length ? <div className={styles.noResults}><SearchRounded/><h3>فایلی با این مشخصات پیدا نشد</h3><p>جستجو یا نوع معامله را تغییر دهید تا فایل‌های همین صفحه را ببینید.</p><button type="button" onClick={clearFilters} className={styles.secondaryLink}>پاک کردن فیلترها</button></div> : <div className={styles.grid}>{shown.map(item => <div className={styles.cardSlot} key={item.id}><CardFile data={item} appearance="showcase"/></div>)}</div>}
    <footer className={styles.pagination}><span>{filtered ? `${shown.length.toLocaleString("fa-IR")} نتیجه از ${rows.length.toLocaleString("fa-IR")} فایل این صفحه` : current?.total ? `نمایش ${((page - 1) * pageSize + 1).toLocaleString("fa-IR")} تا ${Math.min(page * pageSize, current.total).toLocaleString("fa-IR")} از ${current.total.toLocaleString("fa-IR")} فایل ذخیره‌شده` : ""}</span>{(current?.pages ?? 0) > 1 && <Pagination page={page} count={current?.pages} onChange={(_, next) => {clearFilters(); setPage(next);}} color="primary" shape="rounded" aria-label="صفحه‌های علاقه‌مندی‌ها"/>}</footer>
  </section>;
  return <div className={styles.page}><SavedItemsHeader count={pending ? undefined : user && enabled ? current?.total : undefined}/>{content}</div>;
}
