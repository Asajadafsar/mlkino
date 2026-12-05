"use client";

import {useEffect, useRef, useState} from "react";
import {Alert, Box, LinearProgress} from "@mui/material";
import {apiOrigin} from "../Core/Session";

export type MapPoint = {id?: number; kind?: "file" | "request"; title: string; latitude: number; longitude: number};

export default function PublicMap({points, height = "min(64dvh, 590px)"}: {points: MapPoint[]; height?: string}) {
  const container = useRef<HTMLDivElement>(null);
  const [tileError, setTileError] = useState(false);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let dispose: (() => void) | undefined;
    let cancelled = false;
    void import("leaflet").then(L => {
      if (cancelled || !container.current) return;
      const element = container.current;
      const map = L.map(element, {scrollWheelZoom: false, maxBounds: [[23, 42], [42, 65]], minZoom: 5, maxZoom: 18})
        .setView([33, 53], 5);
      L.tileLayer(apiOrigin() + "/api/panel/public/tiles/{z}/{x}/{y}.png", {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        minZoom: 5, maxZoom: 18,
      }).on("tileerror", () => setTileError(true)).on("tileload", () => setTileError(false)).addTo(map);
      const positions: [number, number][] = [];
      for (const point of points) {
        const {latitude, longitude} = point;
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || latitude < 23 || latitude > 42 || longitude < 42 || longitude > 65) continue;
        const position: [number, number] = [latitude, longitude];
        positions.push(position);
        const popup = document.createElement("div");
        popup.dir = "rtl";
        const title = document.createElement("strong");
        title.textContent = point.title;
        popup.append(title);
        if (point.id && point.kind) {
          const link = document.createElement("a");
          link.href = (point.kind === "request" ? "/requests/" : "/property/") + point.id;
          link.textContent = "مشاهدهٔ جزئیات";
          link.style.display = "block";
          popup.append(link);
        }
        const icon = L.divIcon({className: "public-map-pin", iconSize: [21, 21], iconAnchor: [10, 10]});
        L.marker(position, {icon, title: point.title}).bindPopup(popup).addTo(map);
      }
      const resize = () => map.invalidateSize({pan: false, debounceMoveend: true});
      const observer = new ResizeObserver(resize);
      observer.observe(element);
      if (positions.length) map.fitBounds(positions, {padding: [28, 28], maxZoom: 14});
      setLoading(false);
      dispose = () => {observer.disconnect(); map.remove();};
    }).catch(() => {if (!cancelled) {setLoading(false); setTileError(true);}});
    return () => {cancelled = true; dispose?.();};
  }, [points]);

  return <Box sx={{position: "relative", isolation: "isolate"}}>
    {loading && <LinearProgress aria-label="بارگیری نقشه"/>}
    <Box ref={container} dir="ltr" role="region" aria-label="نقشهٔ موقعیت" sx={{height, minHeight: 210, width: "100%", zIndex: 0}}/>
    {tileError && <Alert severity="warning">بخشی از نقشه دریافت نشد. نشانگرها و جزئیات در دسترس‌اند.</Alert>}
  </Box>;
}
