"use client";
import {useEffect, useId, useRef, useState, type FormEvent} from "react";
import Link from "next/link";
import {Alert, Button, CircularProgress, Dialog, DialogContent, IconButton, Skeleton, TextField} from "@mui/material";
import {useTheme} from "@mui/material/styles";
import CloseRounded from "@mui/icons-material/CloseRounded";
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded";
import ChevronLeftRounded from "@mui/icons-material/ChevronLeftRounded";
import CheckCircleRounded from "@mui/icons-material/CheckCircleRounded";
import {reportOperation} from "@/app/Core/OperationFeedback";
import {apiOrigin, useLandingSession} from "@/app/Core/Session";
import {propertyTitle} from "@/app/Core/listings";
import {addDays, availableSlots, calendarDays, dayKey, latinDigits, normalizePhone, slotLabel, timeChoices, WINDOW_DAYS} from "@/app/Core/visitCalendar.mjs";
import type {PropertyType} from "@/app/Core/types";
import styles from "./visit-request.module.css";

type Slot = {id: number; starts_at: string; ends_at: string};
type Props = {open: boolean; onClose: () => void; property: PropertyType};

export default function VisitRequestModal({open, ...props}: Props) {
  return open ? <VisitRequestForm {...props}/> : null;
}

function VisitRequestForm({onClose, property}: Omit<Props, "open">) {
  const theme = useTheme(), id = useId();
  const {user, loading: sessionLoading} = useLandingSession();
  const [clock, setClock] = useState(() => Date.now());
  const [slots, setSlots] = useState<Slot[]>([]);
  const [selectedId, setSelectedId] = useState<number>();
  const [day, setDay] = useState(() => dayKey(Date.now()));
  const [windowStart, setWindowStart] = useState(() => dayKey(Date.now()));
  const [saved, setSaved] = useState<Slot | null>(null);
  const [loading, setLoading] = useState(Boolean(property.published));
  const [reload, setReload] = useState(0);
  const posting = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [name, setName] = useState<string | null>(null);
  const [phone, setPhone] = useState("");
  const [errors, setErrors] = useState<{name?: string; phone?: string}>({});
  const nameValue = name ?? user?.full_name ?? "";
  const selected = slots.find(slot => slot.id === selectedId);
  const cannotBook = submitting || loading || Boolean(loadError) || !selected || sessionLoading || !user || !property.published;

  useEffect(() => {
    if (!property.published) return;
    const controller = new AbortController();
    async function loadSlots() {
      setLoading(true); setLoadError("");
      try {
        const response = await fetch(`${apiOrigin()}/api/panel/public/catalog/${property.id}/visit-slots/`, {signal: controller.signal, cache: "no-store"});
        if (!response.ok) throw Error();
        const result = (await response.json()).data;
        if (!Array.isArray(result?.results)) throw Error();
        const now = Date.now();
        const rows = availableSlots(result.results, now);
        if (controller.signal.aborted) return;
        const first = rows[0] ? dayKey(rows[0].starts_at) : dayKey(Date.now());
        setClock(now); setSlots(rows);
        setSelectedId(current => rows.some(slot => slot.id === current) ? current : undefined);
        setDay(current => rows.some(slot => dayKey(slot.starts_at) === current) ? current : first);
        setWindowStart(current => {const start = current < dayKey(Date.now()) ? dayKey(Date.now()) : current; return rows.some(slot => dayKey(slot.starts_at) >= start && dayKey(slot.starts_at) <= addDays(start, WINDOW_DAYS - 1)) ? start : first;});
      } catch {
        if (!controller.signal.aborted) {setSlots([]); setSelectedId(undefined); setLoadError("دریافت زمان‌های بازدید انجام نشد.");}
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void loadSlots();
    return () => controller.abort();
  }, [property.id, property.published, reload]);

  useEffect(() => {
    if (submitting || saved) return;
    const refresh = () => setReload(value => value + 1);
    const timer = window.setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    return () => {window.clearInterval(timer); window.removeEventListener("focus", refresh);};
  }, [submitting, saved]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || !user || posting.current || loading || loadError) return;
    const visitorName = nameValue.trim(), visitorPhone = normalizePhone(phone);
    const invalid = {name: visitorName.length < 2 || visitorName.length > 200 ? "نام خود را حداقل با دو حرف وارد کنید." : undefined, phone: !/^09\d{9}$/.test(visitorPhone) ? "شماره موبایل معتبر وارد کنید." : undefined};
    setErrors(invalid);
    if (invalid.name || invalid.phone) return;
    const bookingSlot = selected;
    posting.current = true; setSubmitting(true); setSubmitError("");
    try {
      const origin = apiOrigin();
      const csrfResponse = await fetch(`${origin}/api/accounts/csrf/`, {credentials: "include", cache: "no-store"});
      if (!csrfResponse.ok) throw Error();
      const {csrfToken} = await csrfResponse.json();
      const response = await fetch(`${origin}/api/panel/public/catalog/${property.id}/visits/`, {method: "POST", credentials: "include", headers: {"Content-Type": "application/json", "X-CSRFToken": csrfToken}, body: JSON.stringify({slot_id: bookingSlot.id, visitor_name: visitorName, visitor_phone: visitorPhone})});
      if (response.status === 401) {setSubmitError("برای ثبت بازدید دوباره وارد حساب خود شوید."); return;}
      const body = await response.json();
      if (!response.ok) {
        const message = body.message || body.detail;
        setSubmitError(typeof message === "string" && /[\u0600-\u06ff]/.test(message) ? message : "ثبت درخواست انجام نشد؛ زمان دیگری انتخاب کنید.");
        setReload(value => value + 1);
        return;
      }
      setSaved(bookingSlot);
      reportOperation("درخواست بازدید ثبت شد.", "success");
    } catch {setSubmitError("ثبت درخواست بازدید انجام نشد. دوباره تلاش کنید.");}
    finally {posting.current = false; setSubmitting(false);}
  }

  const days = calendarDays(windowStart, clock), times = timeChoices(day, slots);
  const firstDay = dayKey(clock), lastDay = slots.at(-1) ? dayKey(slots.at(-1)!.starts_at) : firstDay;
  const login = process.env.NODE_ENV === "development" ? `http://${typeof window === "undefined" ? "localhost" : window.location.hostname}:3000/login` : "/panel/login";
  const moveWindow = (amount: number) => {
    const candidate = addDays(windowStart, amount), next = candidate < firstDay ? firstDay : candidate;
    setWindowStart(next);
    const first = slots.find(slot => dayKey(slot.starts_at) >= next && dayKey(slot.starts_at) <= addDays(next, WINDOW_DAYS - 1));
    setDay(first ? dayKey(first.starts_at) : next); setSelectedId(undefined); setSubmitError("");
  };

  return <Dialog open onClose={submitting ? undefined : onClose} fullWidth maxWidth={false} aria-labelledby={`${id}-title`} aria-describedby={`${id}-property`} slotProps={{paper: {className: styles.paper, style: {"--visit-accent": theme.palette.primary.main, "--visit-ink": theme.palette.text.primary, "--visit-paper": theme.palette.background.paper, "--visit-accent-text": theme.palette.primary.contrastText, "--visit-disabled-bg": theme.palette.mode === "dark" ? "#293548" : "#edf1f7", "--visit-disabled-ink": theme.palette.mode === "dark" ? "#c3d0e3" : "#596b87", "--visit-disabled-line": theme.palette.mode === "dark" ? "#41516b" : "#dce4ef"} as React.CSSProperties}}}>
    <header className={styles.heading}><h2 id={`${id}-title`}>درخواست بازدید</h2><IconButton aria-label="بستن درخواست بازدید" onClick={onClose} disabled={submitting} size="small"><CloseRounded/></IconButton></header>
    <span className={styles.srOnly} id={`${id}-property`}>بازدید از {propertyTitle(property)}</span>
    {saved ? <DialogContent className={styles.content}><div className={styles.success} role="status"><CheckCircleRounded/><h3>درخواست بازدید ثبت شد</h3><p>{slotLabel(saved)}</p><small>پس از تأیید کارشناس، زمان بازدید قطعی می‌شود.</small><Button variant="contained" fullWidth onClick={onClose}>بستن</Button></div></DialogContent> : <form onSubmit={submit} className={styles.form} noValidate>
      <DialogContent className={styles.content}>
        <div className={styles.field}><label htmlFor={`${id}-name`}>نام شما</label><TextField id={`${id}-name`} value={nameValue} onChange={event => {setName(event.target.value); setErrors(current => ({...current, name: undefined}));}} disabled={submitting} fullWidth size="small" autoComplete="name" error={Boolean(errors.name)} helperText={errors.name} slotProps={{htmlInput: {maxLength: 200, required: true}}}/></div>
        <section className={styles.calendar} aria-labelledby={`${id}-date-title`} aria-busy={loading}>
          <h3 id={`${id}-date-title`}>تاریخ و زمان</h3>
          <div className={styles.dayHeading}><span>روز</span>{slots.length > 0 && <div><IconButton size="small" aria-label="روزهای قبل" disabled={submitting || loading || windowStart <= firstDay} onClick={() => moveWindow(-WINDOW_DAYS)}><ChevronRightRounded/></IconButton><IconButton size="small" aria-label="روزهای بعد" disabled={submitting || loading || addDays(windowStart, WINDOW_DAYS - 1) >= lastDay} onClick={() => moveWindow(WINDOW_DAYS)}><ChevronLeftRounded/></IconButton></div>}</div>
          {loading ? <div className={styles.days} role="status" aria-label="دریافت زمان‌های بازدید">{days.map(date => <Skeleton variant="rounded" key={date.key} height={64}/>)}</div> : <div className={styles.days} role="group" aria-label="روز بازدید">{days.map(date => <Button key={date.key} type="button" className={`${styles.day} ${date.friday ? styles.friday : ""}`} aria-label={date.label} aria-pressed={day === date.key && slots.some(slot => dayKey(slot.starts_at) === day)} disabled={submitting || !slots.some(slot => dayKey(slot.starts_at) === date.key)} onClick={() => {setDay(date.key); setSelectedId(undefined); setSubmitError("");}}><small>{date.weekday}</small><strong>{date.day}</strong><span>{date.month}</span></Button>)}</div>}
          <div className={styles.timeHeading}><span>ساعت</span><small>به وقت تهران</small></div>
          <div className={styles.times} role="group" aria-label="ساعت بازدید">{times.map(choice => <Button type="button" key={choice.key} className={styles.time} aria-pressed={Boolean(choice.slot && selectedId === choice.slot.id)} aria-label={choice.slot ? slotLabel(choice.slot) : `${choice.label}، قابل رزرو نیست`} disabled={loading || submitting || !choice.slot} onClick={() => {setSelectedId(choice.slot?.id); setSubmitError("");}}>{choice.label}</Button>)}</div>
          {loadError ? <Alert severity="error" action={<Button onClick={() => setReload(value => value + 1)}>تلاش مجدد</Button>}>{loadError}</Alert> : !loading && !slots.length && <Alert severity="info" action={<Button onClick={() => setReload(value => value + 1)}>بازخوانی</Button>}>زمان آزادی برای بازدید این ملک ثبت نشده است.</Alert>}
        </section>
        <div className={styles.field}><label htmlFor={`${id}-phone`}>شماره تماس</label><TextField id={`${id}-phone`} type="tel" value={phone} onChange={event => {setPhone(latinDigits(event.target.value)); setErrors(current => ({...current, phone: undefined}));}} disabled={cannotBook} fullWidth size="small" autoComplete="tel" error={Boolean(errors.phone)} helperText={errors.phone} slotProps={{htmlInput: {inputMode: "tel", maxLength: 20, dir: "ltr", required: true}}}/></div>
        {!sessionLoading && !user && <Alert severity="info" action={<Button component={Link} href={login} target="_blank" rel="noopener">ورود</Button>}>برای ثبت درخواست وارد حساب خود شوید.</Alert>}
        {submitError && <Alert severity="error">{submitError}</Alert>}
      </DialogContent>
      <footer className={styles.footer}><Button fullWidth variant="contained" type="submit" disabled={cannotBook} startIcon={submitting ? <CircularProgress size={16}/> : undefined}>{submitting ? "در حال ثبت…" : "ثبت"}</Button></footer>
    </form>}
  </Dialog>;
}
