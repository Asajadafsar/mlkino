"use client";

import {useEffect, useRef, useState, useSyncExternalStore} from "react";
import {Box, Button, Grid, Paper, Stack, Typography} from "@mui/material";
import RefreshRounded from "@mui/icons-material/RefreshRounded";
import {usePathname, useSearchParams} from "next/navigation";
import FileToolbar from "../Components/Sort/Sort";
import CardFileView from "../Components/Card/CardFileView";
import CatalogSkeletons from "../Components/Card/CatalogSkeletons";
import {useCatalogViewPreference} from "../Core/useCatalogViewPreference";
import {useLandingAppearance} from "../Core/Appearance";
import {useInfinitePublicFiles} from "../Core/useInfinitePublicFiles";
import ResponsiveFilter from "../Components/Filter/ResponsiveFilter";
import {catalogFilters, expandedPublicParams, clearPublicFilters, readPublicFilters, withPublicFilters, rangeError, type FilterState} from "../Core/publicFilters";

import {readPublicOrdering, withPublicOrdering, type PublicOrdering} from "../Core/publicOrdering";

const FILTER_CHANGE = "mlkino:public-filter-change";
function subscribeToFilters(listener: () => void) {
  window.addEventListener("popstate", listener);
  window.addEventListener(FILTER_CHANGE, listener);
  return () => {window.removeEventListener("popstate", listener); window.removeEventListener(FILTER_CHANGE, listener);};
}
function browserQuery() {return window.location.search.replace(/^\?/, "");}
function navigateFilters(target: string) {
  window.history.pushState(null, "", target);
  window.dispatchEvent(new Event(FILTER_CHANGE));
}

export default function FilesList({featured = false, kind = "file"}: {featured?: boolean; kind?: "file" | "request"}) {
  const pathname = usePathname();
  const [view, setView] = useCatalogViewPreference(kind === "request" ? "requests" : featured ? "vip" : "files");
  const appearance = useLandingAppearance();
  const configuredTitle = appearance.labels?.[kind === "request" ? "landing.page.requests" : "landing.page.files"];
  const searchParams = useSearchParams();
  const query = useSyncExternalStore(subscribeToFilters, browserQuery, () => searchParams.toString());
  const source = `${pathname}?${query}`;
  let params = new URLSearchParams(query), queryError = '';
  try {params = expandedPublicParams(params);} catch (failure) {queryError = (failure as Error).message;}
  const [draft, setDraft] = useState<{source: string; value: FilterState}>();
  const value = draft?.source === source ? draft.value : readPublicFilters(params);
  const error = queryError || rangeError(...value.areaRange) || rangeError(params.get("priceFrom") || "", params.get("priceTo") || "", "قیمت");
  const filters = catalogFilters(params, featured);
  const result = useInfinitePublicFiles(filters.toString(), kind, !queryError && !rangeError(params.get("areaFrom") || "", params.get("areaTo") || "") && !rangeError(params.get("priceFrom") || "", params.get("priceTo") || "", "قیمت"));
  const {items: properties, count: total, loading, hasMore, loadMore, retry} = result;
  const sentinel = useRef<HTMLDivElement>(null);
  const from = properties.length ? (result.firstPage - 1) * result.pageSize + 1 : 0;

  useEffect(() => {
    const target = sentinel.current;
    if (!target || !hasMore || loading || result.error || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) void loadMore();
    }, {rootMargin: "320px 0px"});
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasMore, loading, result.error, result.page, loadMore]);
  const change = (next: FilterState) => {
    if (rangeError(...next.areaRange)) {setDraft({source, value: next}); return;}
    let current = new URLSearchParams(window.location.search);
    try {current = expandedPublicParams(current);} catch {current.delete("advanced");}
    const params = withPublicFilters(current, next);
    const target = `${pathname}?${params}`;
    setDraft({source: target, value: next});
    navigateFilters(target);
  };
  const changeOrdering = (ordering: PublicOrdering) => {
    const next = withPublicOrdering(new URLSearchParams(window.location.search), ordering);
    navigateFilters(`${pathname}?${next}`);
  };
  const reset = () => {
    const params = clearPublicFilters(new URLSearchParams(window.location.search));
    const target = `${pathname}?${params}`;
    setDraft({source: target, value: readPublicFilters(params)});
    navigateFilters(target);
  };

  return (
    <Grid container spacing={2}>
      <ResponsiveFilter value={value} onChange={change} onReset={reset}/>

      {/* کارت‌ها */}
      <Grid
        container
        component="section"
        aria-label="نتایج جستجو"
        aria-busy={loading}
        size={{ xs: 12, md: 8, lg: 9 }}
        rowSpacing={2}
        columnSpacing={1}
        sx={{alignContent: "flex-start"}}
      >
        {configuredTitle && <Grid size={12}><Typography component="h1" variant="h5">{configuredTitle}</Typography></Grid>}
        <Grid size={12}>
          <FileToolbar viewValue={view} onViewChange={setView} sortValue={readPublicOrdering(params)} onSortChange={changeOrdering} total={total} from={from} to={properties.length ? from + properties.length - 1 : 0}/>
        </Grid>
        {error && <Grid size={12}><Typography role="alert" color="error">{error}</Typography></Grid>}
        {properties.map((item) => (
          <Grid component="article" aria-label={item.title || item.propertyType} size={view === "list" ? 12 : { xs: 12, sm: 6, lg: 4, xl: 3 }} key={item.id}>
            <CardFileView view={view} data={item} mode={kind} />
          </Grid>
        ))}
        {loading && !error && <Grid size={12}><CatalogSkeletons view={view} more={properties.length > 0}/></Grid>}
        {result.error && <Grid size={12}><Paper variant="outlined" sx={{p: 3, borderRadius: 3}}><Stack sx={{alignItems: "center", gap: 2}}>
          <Typography role="alert" color="error">{properties.length ? "دریافت ادامهٔ نتایج انجام نشد؛ موارد قبلی همچنان در دسترس‌اند." : result.error}</Typography>
          <Button variant="outlined" startIcon={<RefreshRounded/>} onClick={() => void retry()}>تلاش مجدد</Button>
        </Stack></Paper></Grid>}
        {!loading && !result.error && !error && total !== undefined && !properties.length && <Grid size={12}><Paper variant="outlined" sx={{p:4,textAlign:"center",borderRadius:4}}>
          <Typography role="status" sx={{fontWeight:800}}>{total ? "در این صفحه نتیجه‌ای وجود ندارد." : "نتیجه‌ای با این فیلترها پیدا نشد."}</Typography>
          {total > 0 && <Button sx={{mt: 2}} onClick={() => {const next = new URLSearchParams(window.location.search); next.delete("page"); navigateFilters(`${pathname}?${next}`);}}>مشاهدهٔ نتایج از ابتدا</Button>}
        </Paper></Grid>}
        {hasMore && !loading && !result.error && <Grid size={12}>
          <Box ref={sentinel} aria-hidden="true" sx={{height: 1}}/>
          <Box sx={{display: "flex", justifyContent: "center", py: 1}}><Button variant="outlined" onClick={() => void loadMore()}>نمایش موارد بیشتر</Button></Box>
        </Grid>}
        {!hasMore && !loading && !result.error && properties.length > 0 && <Grid size={12}><Typography role="status" color="text.secondary" sx={{py: 2, textAlign: "center"}}>همهٔ نتایج نمایش داده شدند.</Typography></Grid>}

      </Grid>
    </Grid>
  );
}
