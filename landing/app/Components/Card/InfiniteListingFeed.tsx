"use client";

import {useEffect, useRef, useState} from "react";
import type {PropertyType} from "@/app/Core/types";
import {getPublicFiles} from "@/app/Core/publicFiles";
import {apiOrigin} from "@/app/Core/Session";
import LoadingView from "@/app/LoadingView";
import ListingCard from "./ListingCard";
import styles from "./infinite-listing-feed.module.css";

const PAGE_SIZE = 8;
const HOME_LIMIT = 48;

export default function InfiniteListingFeed({featured = false, kind = "file", label}: {featured?: boolean; kind?: "file" | "request"; label: string}) {
  const [items, setItems] = useState<PropertyType[]>([]);
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [loadedPage, setLoadedPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState("");
  const sentinel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    const filters = new URLSearchParams({page: String(page), page_size: String(PAGE_SIZE)});
    if (featured) filters.set("featured", "1");
    else if (kind === "file") filters.set("featured", "0");
    getPublicFiles(apiOrigin(), filters.toString(), controller.signal, kind).then(result => {
      if (controller.signal.aborted) return;
      setItems(previous => [...previous, ...result.items.filter(item => !previous.some(old => old.id === item.id))]);
      setHasMore(page * result.pageSize < Math.min(result.count, HOME_LIMIT));
      setLoadedPage(page);
    }).catch(() => {
      if (!controller.signal.aborted) setError(kind === "request" ? "دریافت درخواست‌های ملکی انجام نشد." : "دریافت فایل‌های ملکی انجام نشد.");
    });
    return () => controller.abort();
  }, [featured, kind, page, retry]);

  useEffect(() => {
    const target = sentinel.current;
    if (!target || !hasMore || page !== loadedPage || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      setPage(current => Math.max(current, loadedPage + 1));
    }, {rootMargin: "240px 0px"});
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasMore, loadedPage, page]);

  return <div aria-label={label} className={styles.feed}>
    <div className={styles.cards}>
      {items.map(item => <div key={item.id} className={styles.item}><ListingCard data={item} mode={kind}/></div>)}
    </div>
    {error ? <div role="status">{error} <button type="button" onClick={() => {setError(""); setRetry(value => value + 1);}}>تلاش مجدد</button></div>
      : page !== loadedPage ? <LoadingView compact/>
      : items.length === 0 ? <p role="status">{kind === "request" ? "درخواست منتشرشده‌ای موجود نیست." : "فایل منتشرشده‌ای موجود نیست."}</p> : null}
    {hasMore && page === loadedPage && <>
      <div ref={sentinel} className={styles.sentinel} aria-hidden="true"/>
      <button type="button" className={styles.loadMore} onClick={() => setPage(current => Math.max(current, loadedPage + 1))}>{kind === "request" ? "نمایش درخواست‌های بیشتر" : "نمایش فایل‌های بیشتر"}</button>
    </>}
  </div>;
}
