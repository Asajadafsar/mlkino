"use client";

import {useLandingSession} from "../../Core/Session";
import {canShowPropertySubmission, propertySubmissionUrls} from "../../Core/submissionAccess";
import {Box, CircularProgress, Menu, MenuItem} from "@mui/material";
import HomeWorkRounded from "@mui/icons-material/HomeWorkRounded";
import ManageSearchRounded from "@mui/icons-material/ManageSearchRounded";
import ArrowBackRounded from "@mui/icons-material/ArrowBackRounded";
import InfoOutlined from "@mui/icons-material/InfoOutlined";
import styles from "./submit-menu.module.css";

export default function SubmitMenu({ anchorEl, onClose, id, triggerId, placement = "bottom" }: {
  anchorEl: HTMLElement | null;
  onClose: () => void;
  id: string;
  triggerId?: string;
  placement?: "top" | "bottom";
}) {
  const {user, loading} = useLandingSession();
  const urls = propertySubmissionUrls();
  const allowed = canShowPropertySubmission(user?.role, loading);
  return (
    <Menu
      id={id}
      anchorEl={anchorEl}
      open={Boolean(anchorEl)}
      onClose={onClose}
      marginThreshold={12}
      anchorOrigin={{ vertical: placement === "top" ? "top" : "bottom", horizontal: "center" }}
      transformOrigin={{ vertical: placement === "top" ? "bottom" : "top", horizontal: "center" }}
      slotProps={{
        paper: { sx: { width: 360, maxWidth: "calc(100vw - 24px)", borderRadius: "22px", p: 1, m: 0,
          border: "1px solid #e3eaf7", background: "var(--mlkino-surface, #fff)", color: "var(--mlkino-text, #14204b)", boxShadow: "0 16px 54px #142b5830" } },
        list: { "aria-label": triggerId ? undefined : "گزینه‌های ثبت", "aria-labelledby": triggerId, sx: { p: 0 } },
      }}
    >
      <Box component="li" role="presentation" className={styles.heading}>
        <span className={styles.eyebrow}>یک قدم تا شروع</span>
        <strong>ملک دارید یا دنبال ملک هستید؟</strong>
        <p>گزینهٔ متناسب با نیازتان را انتخاب کنید.</p>
      </Box>
      {loading ? <Box component="li" role="presentation" className={styles.message}>
        <div role="status" aria-live="polite"><CircularProgress size={20}/><span>در حال بررسی حساب کاربری…</span></div>
      </Box> : allowed ? [
        { href: urls.file, title: "ثبت ملک", caption: "ملک خود را برای فروش یا اجاره ثبت کنید.", Icon: HomeWorkRounded, tone: styles.property },
        { href: urls.request, title: "درخواست ملک", caption: "بگویید چه ملکی برای خرید یا اجاره می‌خواهید.", Icon: ManageSearchRounded, tone: styles.request },
      ].map(({ href, title, caption, Icon, tone }) => (
        // The panel is a separate React app, including on the same production domain.
        <MenuItem component="a" href={href} key={href} onClick={onClose} className={styles.item} sx={{ gap: 1.5, p: "14px 12px", m: "6px 0", borderRadius: "15px", whiteSpace: "normal" }}>
          <span className={`${styles.icon} ${tone}`}><Icon/></span>
          <span className={styles.copy}><strong>{title}</strong><span>{caption}</span></span>
          <ArrowBackRounded className={styles.arrow}/>
        </MenuItem>
      )) : <Box component="li" role="presentation" className={styles.message}>
        <div><InfoOutlined/><strong>این حساب دسترسی ثبت ندارد</strong></div>
        <p>برای ثبت ملک یا درخواست، با حساب مالک، متقاضی یا دفتر املاک وارد شوید. دسترسی مدیر سیستم برای مدیریت و مشاهده است.</p>
      </Box>}
      {!loading && !allowed && <MenuItem component="a" href={urls.panel} onClick={onClose} className={styles.management} sx={{borderRadius: "12px", gap: 1, justifyContent: "space-between"}}>رفتن به پنل مدیریت<ArrowBackRounded fontSize="small"/></MenuItem>}
      {!loading && allowed && <Box component="li" role="presentation" className={styles.note}>{user ? "ادامهٔ ثبت در پنل ملکینو انجام می‌شود." : "برای ادامهٔ ثبت، ابتدا وارد حساب کاربری خود شوید."}</Box>}
    </Menu>
  );
}
