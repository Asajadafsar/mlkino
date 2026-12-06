"use client";

import LoadingView from "../LoadingView";
import { Grid, Pagination, Paper, Typography } from "@mui/material";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import FileToolbar from "../Components/Sort/Sort";
import CardFile from "../Components/Card/CardFile";
import {useLandingAppearance} from "../Core/Appearance";
import { usePublicFiles } from "../Core/usePublicFiles";
import ResponsiveFilter from "../Components/Filter/ResponsiveFilter";

export default function FilesList({featured = false, kind = "file"}: {featured?: boolean; kind?: "file" | "request"}) {
  const router = useRouter(), pathname = usePathname();
  const appearance = useLandingAppearance();
  const configuredTitle = appearance.labels?.[kind === "request" ? "landing.page.requests" : "landing.page.files"];
  const searchParams = useSearchParams();
  const filters = new URLSearchParams();
  for (const key of ["page", "province", "county", "city", "district", "neighborhood", "propertyType", "contractType", "areaFrom", "areaTo", "priceFrom", "priceTo", "roomCount", "buildYear", "totalFloor", "floor"]) {
    const value = searchParams.get(key);
    if (value) filters.set(key, value);
  }
  const deal = searchParams.get("deal"), land = searchParams.get("landSubtype"), search = searchParams.get("q"), rooms = searchParams.get("rooms");
  if (!filters.has("contractType") && (deal === "buy" || deal === "rent")) filters.set("contractType", deal === "buy" ? "فروش" : "رهن و اجاره");
  if (land) filters.set("landUse", land);
  if (search) filters.set("search", search);
  if (rooms) filters.set("roomsFrom", rooms);
  if (featured) filters.set("featured", "1");
  const result = usePublicFiles(filters.toString(), kind);
  const properties = result?.data?.items || [];
  const pages = result?.data ? Math.ceil(result.data.count / result.data.pageSize) : 0;

  return (
    <Grid container spacing={2}>
      <ResponsiveFilter />

      {/* کارت‌ها */}
      <Grid
        container
        size={{ xs: 12, md: 8, lg: 9 }}
        rowSpacing={2}
        columnSpacing={1}
      >
        {configuredTitle && <Grid size={12}><Typography component="h1" variant="h5">{configuredTitle}</Typography></Grid>}
        <FileToolbar />
        {properties.map((item) => (
          <Grid size={{ xs: 12, sm: 6, lg: 4, xl: 3 }} key={item.id}>
            <CardFile data={item} mode={kind} />
          </Grid>
        ))}
        {!result && <Grid size={12}><LoadingView compact/></Grid>}
        {result && !properties.length && <Grid size={12}><Paper variant="outlined" sx={{p:4,textAlign:"center",borderRadius:4}}><Typography role="status" sx={{fontWeight:800}}>{result.error || "نتیجه‌ای با این فیلترها پیدا نشد."}</Typography></Paper></Grid>}
        {pages > 1 && <Grid size={12}><Pagination count={pages} page={Number(filters.get("page")) || 1} onChange={(_, page) => {const next = new URLSearchParams(searchParams); next.set("page", String(page)); router.push(`${pathname}?${next}`);}}/></Grid>}

      </Grid>
    </Grid>
  );
}
