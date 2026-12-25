"use client";

import {useState, useSyncExternalStore} from "react";
import LoadingView from "../LoadingView";
import { Grid, Pagination, Paper, Typography } from "@mui/material";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import FileToolbar from "../Components/Sort/Sort";
import CardFileView from "../Components/Card/CardFileView";
import {useCatalogViewPreference} from "../Core/useCatalogViewPreference";
import {useLandingAppearance} from "../Core/Appearance";
import { usePublicFiles } from "../Core/usePublicFiles";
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
  const router = useRouter(), pathname = usePathname();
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
  const result = usePublicFiles(filters.toString(), kind, !queryError && !rangeError(params.get("areaFrom") || "", params.get("areaTo") || "") && !rangeError(params.get("priceFrom") || "", params.get("priceTo") || "", "قیمت"));
  const properties = result?.data?.items || [];
  const total = result?.data?.count;
  const pageSize = result?.data?.pageSize || 24;
  const page = Number(filters.get("page")) || 1;
  const pages = Math.ceil((total ?? 0) / pageSize);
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
        size={{ xs: 12, md: 8, lg: 9 }}
        rowSpacing={2}
        columnSpacing={1}
        sx={{alignContent: "flex-start"}}
      >
        {configuredTitle && <Grid size={12}><Typography component="h1" variant="h5">{configuredTitle}</Typography></Grid>}
        <Grid size={12}>
          <FileToolbar viewValue={view} onViewChange={setView} sortValue={readPublicOrdering(params)} onSortChange={changeOrdering} total={total} from={properties.length ? (page - 1) * pageSize + 1 : 0} to={properties.length ? (page - 1) * pageSize + properties.length : 0}/>
        </Grid>
        {error && <Grid size={12}><Typography role="alert" color="error">{error}</Typography></Grid>}
        {properties.map((item) => (
          <Grid size={view === "list" ? 12 : { xs: 12, sm: 6, lg: 4, xl: 3 }} key={item.id}>
            <CardFileView view={view} data={item} mode={kind} />
          </Grid>
        ))}
        {!result && !error && <Grid size={12}><LoadingView compact/></Grid>}
        {result && !properties.length && <Grid size={12}><Paper variant="outlined" sx={{p:4,textAlign:"center",borderRadius:4}}><Typography role="status" sx={{fontWeight:800}}>{result.error || "نتیجه‌ای با این فیلترها پیدا نشد."}</Typography></Paper></Grid>}
        {pages > 1 && <Grid size={12}><Pagination count={pages} page={Number(filters.get("page")) || 1} onChange={(_, page) => {const next = new URLSearchParams(searchParams); next.set("page", String(page)); router.push(`${pathname}?${next}`);}}/></Grid>}

      </Grid>
    </Grid>
  );
}
