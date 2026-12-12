"use client";
import {useEffect, useState} from "react";
import {Alert, Button, Grid, Pagination} from "@mui/material";
import {apiOrigin, useLandingSession} from "@/app/Core/Session";
import {favoriteLogin, useLandingFavorites} from "@/app/Core/Favorites";
import {toPublicFile} from "@/app/Core/publicFiles";
import type {PropertyType} from "@/app/Core/types";
import LoadingView from "@/app/LoadingView";
import CardFile from "../Card/CardFile";
import SavedItemsHeader from "./SavedItemsHeader";

type SavedState = {key: string; items?: PropertyType[]; pages?: number; total?: number; error?: string; login?: boolean};

export default function SavedItems() {
  const {user, loading} = useLandingSession();
  const {revision, enabled} = useLandingFavorites();
  const [state, setState] = useState<SavedState>();
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const key = `${user?.id ?? ""}:${page}:${revision}:${retry}`;
  useEffect(() => {
    if (!user || !enabled) return;
    const controller = new AbortController();
    async function load() {
      try {
        const size = 24;
        const response = await fetch(`${apiOrigin()}/api/panel/workflows/favorites/?kind=file&page=${page}&page_size=${size}`,
          {credentials: "include", signal: controller.signal, cache: "no-store"});
        if (response.status === 401) {
          if (!controller.signal.aborted) setState({key, error: "برای مشاهدهٔ علاقه‌مندی‌ها دوباره وارد حساب شوید.", login: true});
          return;
        }
        if (!response.ok) throw new Error();
        const {data} = await response.json();
        if (!controller.signal.aborted) {
          const pages = Math.ceil(data.total_results / size);
          if (page > Math.max(1, pages)) {setPage(Math.max(1, pages)); return;}
          setState({key, items: data.results.map((row: {property: Parameters<typeof toPublicFile>[0]}) => toPublicFile(row.property)),
            pages, total: data.total_results});
        }
      } catch {
        if (!controller.signal.aborted) setState({key, error: "دریافت فایل‌های ذخیره‌شده انجام نشد."});
      }
    }
    void load();
    return () => controller.abort();
  }, [user, page, key, enabled]);

  const current = state?.key === key ? state : undefined;
  let content;
  if (loading || (user && enabled && !current)) content = <LoadingView compact label="در حال دریافت علاقه‌مندی‌ها"/>;
  else if (!user) content = <Alert severity="info" action={<Button onClick={favoriteLogin}>ورود</Button>}>برای مشاهدهٔ علاقه‌مندی‌ها وارد حساب خود شوید.</Alert>;
  else if (!enabled) content = <Alert severity="info">بخش علاقه‌مندی‌ها موقتاً غیرفعال است.</Alert>;
  else if (current?.error) content = <Alert severity="error" action={<Button onClick={current.login ? favoriteLogin : () => setRetry(value => value + 1)}>{current.login ? "ورود" : "تلاش مجدد"}</Button>}>{current.error}</Alert>;
  else if (!current?.items?.length) content = <Alert severity="info">هیچ فایل ذخیره‌شده‌ای موجود نیست.</Alert>;
  else content = <Grid container spacing={2}>
    {current.items.map(item => <Grid size={{xs:12, sm:6, md:4, lg:3}} key={item.id}><CardFile data={item}/></Grid>)}
    {(current.pages ?? 0) > 1 && <Grid size={12}><Pagination page={page} count={current.pages} onChange={(_, next) => setPage(next)}/></Grid>}
  </Grid>;
  return <><SavedItemsHeader count={current?.total ?? 0}/>{content}</>;
}
