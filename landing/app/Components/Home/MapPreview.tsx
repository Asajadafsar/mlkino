"use client";

import {useEffect, useState} from "react";
import {Alert, Button, Dialog, DialogContent, DialogTitle, LinearProgress, Stack, useMediaQuery} from "@mui/material";
import MapOutlined from "@mui/icons-material/MapOutlined";
import {apiOrigin} from "../../Core/Session";
import PublicMap, {type MapPoint} from "../PublicMap";

export default function MapPreview() {
  const [open, setOpen] = useState(false);
  const [points, setPoints] = useState<MapPoint[]>();
  const [error, setError] = useState(false);
  const mobile = useMediaQuery("(max-width: 700px)");
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    fetch(apiOrigin() + "/api/panel/public/map/", {signal: controller.signal}).then(response => {
      if (!response.ok) throw Error("map unavailable");
      return response.json();
    }).then(({data}) => {
      if (!controller.signal.aborted) {
        setPoints((data.results as MapPoint[]).filter(point => point.kind === "file" || point.kind === "request")
          .map(point => ({...point, latitude: Number(point.latitude), longitude: Number(point.longitude)})));
      }
    }).catch(() => {if (!controller.signal.aborted) setError(true);});
    return () => controller.abort();
  }, [open]);
  return <>
    <Button startIcon={<MapOutlined/>} variant="outlined" onClick={() => {setError(false); setOpen(true);}}>نمایش ملک و درخواست روی نقشه</Button>
    <Dialog open={open} onClose={() => setOpen(false)} fullWidth fullScreen={mobile} maxWidth="lg" aria-labelledby="public-map-title">
      <DialogTitle id="public-map-title">
        <Stack direction="row" sx={{alignItems: "center", justifyContent: "space-between"}}>نقشهٔ املاک و درخواست‌ها
          <Button onClick={() => setOpen(false)}>بستن</Button>
        </Stack>
      </DialogTitle>
      <DialogContent>
        {!points && !error && <LinearProgress aria-label="دریافت موقعیت‌ها"/>}
        {error && <Alert severity="warning">موقعیت‌ها دریافت نشدند. برای تلاش دوباره نقشه را ببندید و باز کنید.</Alert>}
        {points?.length === 0 && <Alert severity="info">موقعیت قابل نمایش برای فایل‌ها و درخواست‌های منتشرشده ثبت نشده است.</Alert>}
        {points && <PublicMap points={points}/>}
      </DialogContent>
    </Dialog>
  </>;
}
