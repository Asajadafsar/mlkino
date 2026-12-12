"use client";

import {useEffect, useRef, useState} from "react";
import {Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography} from "@mui/material";
import PhoneInTalkOutlined from "@mui/icons-material/PhoneInTalkOutlined";
import {apiOrigin, useLandingSession} from "../Core/Session";

function login() {
  const href = process.env.NODE_ENV === "development" ? `http://${window.location.hostname}:3000/login` : "/panel/login";
  window.location.assign(href);
}

export default function ExpertContact({propertyId, label = "تماس با کارشناس", className}: {
  propertyId: number; label?: string; className?: string;
}) {
  const {user, loading} = useLandingSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [contact, setContact] = useState<{userId: number; propertyId: number; phone: string} | null>(null);
  const pending = useRef<AbortController | null>(null);
  const activeContact = user && contact?.userId === user.id && contact.propertyId === propertyId ? contact : null;

  useEffect(() => () => {pending.current?.abort();}, [user?.id, propertyId]);

  async function showContact() {
    if (loading || pending.current) return;
    if (!user) {login(); return;}
    const userId = user.id;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`${apiOrigin()}/api/panel/workflows/properties/${propertyId}/contact/`, {
        credentials: "include", cache: "no-store", signal: controller.signal,
      });
      if (response.status === 401 || response.status === 403) {login(); return;}
      const body = await response.json().catch(() => null);
      if (!response.ok) {setError(typeof body?.message === "string" ? body.message : "دریافت شمارهٔ کارشناس انجام نشد."); return;}
      const phone = body?.data?.phone;
      if (typeof phone !== "string" || !/^\+?\d{8,15}$/.test(phone)) {setError("شماره تماس کارشناس در دسترس نیست."); return;}
      if (!controller.signal.aborted) setContact({userId, propertyId, phone});
    } catch {
      if (!controller.signal.aborted) setError("ارتباط با سرور برقرار نشد؛ دوباره تلاش کنید.");
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setBusy(false);
      }
    }
  }

  return <>
    <button className={className} type="button" disabled={loading || busy} aria-busy={loading || busy} onClick={showContact}>
      <PhoneInTalkOutlined /><span>{busy ? "دریافت شماره…" : label}</span>
    </button>
    {user && error && <Alert severity="error" role="status">{error}</Alert>}
    <Dialog open={Boolean(activeContact)} onClose={() => setContact(null)} maxWidth="xs" fullWidth
      slotProps={{paper: {sx: {borderRadius: 5}}}}>
      <DialogTitle>{label}</DialogTitle>
      <DialogContent><Typography sx={{textAlign: "center", fontSize: 24, fontWeight: 800}}><bdi>{activeContact?.phone}</bdi></Typography></DialogContent>
      <DialogActions sx={{px: 3, pb: 2}}>
        <Button onClick={() => setContact(null)}>بستن</Button>
        {activeContact && <Button component="a" variant="contained" href={`tel:${activeContact.phone}`} startIcon={<PhoneInTalkOutlined />}>تماس تلفنی</Button>}
      </DialogActions>
    </Dialog>
  </>;
}
