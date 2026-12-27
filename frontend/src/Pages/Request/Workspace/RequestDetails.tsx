import {ListEmptyState} from '../../../Components/EmptyState/ListEmptyState'
import {useContext, useEffect, useState} from 'react'
import {Link} from 'react-router-dom'
import {CurrentUserContext} from '../../../Core/CurrentUser'
import {canCreateFollowUp} from '../../../Core/AccessControl'
import {usePanelSettings} from '../../../Core/PanelSettingsContext'
import {Alert, Avatar, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, IconButton, LinearProgress, Radio, RadioGroup, Stack, Tab, Tabs} from '@mui/material'
import CloseRounded from '@mui/icons-material/CloseRounded'
import AssignmentOutlined from '@mui/icons-material/AssignmentOutlined'
import Field from '../../Files/FileInput'
import FileImage from '../../Files/FileImage'
import {FileRecord, fileTitle, safeFileUrl} from '../../Files/filePresentation'
import {DataProvider} from '../../../Core/DataProvider'
import {estateDate} from '../../../Components/Estate/estateFormat'
import {formatRange, toText} from '../../Files/PropertyCard/propertyCardUtils'
import {RequestRecord, RequestNote, requestTitle, requestCode, requestKind, requestState, requestStates, requestBudget, requestArea, requestLocation, matchingRequestFiles} from './requestData'
function Panel({ title, children }: {
    title: string;
    children: React.ReactNode;
}) { return <section className="file-detail-panel"><h3>{title}</h3><div>{children}</div></section>; }
export default function RequestDetails({ row, onClose, onSave, onEdit, manage, initialTab = 'all' }: {
    row: RequestRecord;
    onClose: () => void;
    onSave: (patch: Partial<RequestRecord>) => Promise<void>;
    onEdit: () => void;
    manage: boolean;
    initialTab?: string;
}) {
    const [tab, setTab] = useState(initialTab), [active, setActive] = useState(0), [full, setFull] = useState(false), [status, setStatus] = useState(requestState(row)), [error, setError] = useState(''), [busy, setBusy] = useState(false), [action, setAction] = useState(''), [text, setText] = useState(''), [date, setDate] = useState(''), [files, setFiles] = useState<FileRecord[]>([]), [filesLoading, setFilesLoading] = useState(false), [chosen, setChosen] = useState<number[]>([]);
    const {user} = useContext(CurrentUserContext)
    const {settings} = usePanelSettings()
    const followAllowed = manage && canCreateFollowUp(user.role, user.permissions, settings.features)
    const followState = {followUp: {property_id: row.id, file_name: requestTitle(row), full_name: row.requesterName || row.customerName || '', phone_number: row.requesterPhone || row.customerPhone || ''}}
    const images = (row.images || []).filter((v): v is string => typeof v === 'string' && !!safeFileUrl(v)), show = (key: string) => tab === 'all' || tab === key;
    useEffect(() => setTab(initialTab), [initialTab]);
    useEffect(() => setStatus(row.requestStatus || 'باز'), [row.requestStatus]);
    useEffect(() => { let active = true; if (tab !== 'matches')
        return; setFilesLoading(true); matchingRequestFiles(row, () => active).then(rows => { if (active)
        setFiles(rows); }).catch(e => { if (active)
        setError(e.message); }).finally(() => { if (active)
        setFilesLoading(false); }); return () => { active = false; }; }, [row.id, row.matchedIds, tab, row.city, row.propertyType, row.contractType, row.areaFrom, row.areaTo, row.amenities, row.totalPriceFrom, row.totalPriceTo, row.mortgagePriceFrom, row.mortgagePriceTo, row.roomCount, row.district, row.neighborhood]);
    const save = async (patch: Partial<RequestRecord>) => { if (busy)
        return; setBusy(true); setError(''); try {
        await onSave(patch);
        setAction('');
    }
    catch (e: any) {
        setError(e.response?.data?.message || e.message || 'ذخیره انجام نشد.');
    }
    finally {
        setBusy(false);
    } };
    const start = (kind: string, note?: RequestNote) => { setAction(kind); setText(note?.text || ''); setDate(''); setError(''); };
    const add = async (e: React.FormEvent) => { e.preventDefault(); if (!text.trim())
        return; await save({ internalNote: text }); };
    const sendOffers = async () => { if (!chosen.length || busy)
        return; setBusy(true); setError(''); try {
        const results = await Promise.allSettled(chosen.map(id => DataProvider.post('workflows/offers/', { data: { request_id: row.id, property_id: id, message: 'فایل پیشنهادی مرتبط با درخواست' } })));
            const failed = results.filter(r => r.status === 'rejected');
            if (failed.length)
                throw new Error(`${failed.length.toLocaleString('fa-IR')} پیشنهاد ارسال نشد. منتشر بودن فایل و درخواست را بررسی کنید.`);
        setChosen([]);
        setTab('offers');
    }
    catch (e: any) {
        setError(e.message);
    }
    finally {
        setBusy(false);
    } };
    const notes = row.internalNote ? [{ id: 1, text: row.internalNote, date: row.updated_at || '' }] : [];
    const facts = [['نوع ملک', row.propertyType], ['نوع درخواست', requestKind(row)], ['تعداد اتاق', row.roomCount != null ? Number(row.roomCount).toLocaleString('fa-IR') + ' اتاق' : 'فرقی نمی‌کند'], ['استان', row.province], ['شهر', row.city], ['مناطق مطلوب', toText(row.district)], ['محله‌های مطلوب', toText(row.neighborhood)], ['حداقل متراژ', row.areaFrom?.toLocaleString('fa-IR')], ['حداکثر متراژ', row.areaTo?.toLocaleString('fa-IR')]];
    const contact = <Panel title="متقاضی و مشخصات تماس"><div className="request-contact"><Avatar>{(row.requesterName || row.customerName || '؟').slice(0, 1)}</Avatar><strong>{row.requesterName || row.customerName || 'ثبت نشده'}</strong></div>{row.requesterPhone || row.customerPhone ? <Button component="a" href={'tel:' + (row.requesterPhone || row.customerPhone || '').replace(/[^0-9+]/g, '')}>{row.requesterPhone || row.customerPhone}</Button> : <p>شماره تماس ثبت نشده است.</p>}{row.requesterEmail && <p>{row.requesterEmail}</p>}</Panel>;
    return <><Dialog open onClose={() => !busy && onClose()} fullWidth maxWidth="xl" PaperProps={{ className: 'file-details-paper request-details' }} aria-labelledby="request-details-title"><header className="files-hero request-detail-hero" style={{ '--files-hero-image': "url('/assets/estate-hero-v1.webp')" } as React.CSSProperties}><div><span className="file-code">کد درخواست: {requestCode(row)}</span><h2 id="request-details-title">{requestTitle(row)}</h2><div className="request-header-tags"><Chip label={'متقاضی: ' + (row.requesterName || row.customerName || 'ثبت نشده')}/><Chip label={'نوع درخواست: ' + requestKind(row)}/><Chip label={'اولویت: ' + (row.priority || 'تعیین نشده')}/><Chip label={'وضعیت: ' + requestState(row)}/></div></div><IconButton disabled={busy} aria-label="بستن جزئیات درخواست" onClick={onClose}><CloseRounded /></IconButton></header><DialogContent className="file-detail-scroll">{error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}<div className="request-detail-layout"><main className="request-detail-main"><div className="request-overview"><Panel title="اطلاعات اصلی درخواست"><div className="file-detail-facts">{facts.map(([label, value]) => <div key={label}><span>{label}</span><strong>{value || 'ثبت نشده'}</strong></div>)}</div><div className="file-detail-amenities" style={{ marginTop: 12 }}>{row.amenities?.map(a => <span key={a}>✓ {a}</span>)}</div></Panel><div className="request-gallery">{images.length ? <><button type="button" onClick={() => setFull(true)} className="request-gallery-main"><FileImage src={images[active] || images[0]} alt={requestTitle(row)}/><span>{(active + 1).toLocaleString('fa-IR')} / {images.length.toLocaleString('fa-IR')}</span></button><div>{images.map((url, i) => <button key={url + i} type="button" aria-label={`تصویر درخواست ${i + 1}`} aria-pressed={active === i} onClick={() => setActive(i)}><FileImage src={url} alt=""/></button>)}</div></> : <div className="file-gallery-empty"><AssignmentOutlined /><span>تصویر مرجعی ثبت نشده است.</span></div>}</div></div>
 <Tabs className="file-detail-tabs" value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" scrollButtons="auto">{[['all', 'اطلاعات کلی'], ['preferences', 'نیازها و ترجیحات'], ['areas', 'مناطق انتخابی'], ['budget', 'بودجه و متراژ'], ['contact', 'متقاضی و تماس'], ['expert', 'کارشناس'], ['matches', 'فایل‌های منطبق'], ['follow', 'پیگیری‌ها'], ['offers', 'پیشنهادها'], ['notes', 'یادداشت‌ها'], ['appointments', 'تماس‌ها'], ['documents', 'پیوست‌ها']].map(([value, label]) => <Tab key={value} value={value} label={label}/>)}</Tabs>
 <div className="request-detail-panels">{show('preferences') && <Panel title="نیازها و ترجیحات"><div className="file-detail-facts">{[['طبقات ترجیحی', row.floorPreferences?.join('، ')], ['جهت واحد', row.direction], ['سال ساخت موردنظر', row.buildYear], ['وضعیت سند', row.documentType]].map(([label, value]) => <div key={label}><span>{label}</span><strong>{value || 'فرقی نمی‌کند'}</strong></div>)}</div><p className="file-detail-description">{row.preferences || row.description || 'ترجیحات دیگری ثبت نشده است.'}</p></Panel>}{show('contact') && contact}{show('expert') && <Panel title="کارشناس مسئول"><div className="request-contact"><Avatar>{row.expertName?.slice(0, 1) || '؟'}</Avatar><strong>{row.expertName || 'تعیین نشده'}</strong></div>{row.expertPhone && <p dir="ltr">{row.expertPhone}</p>}{manage && <Button onClick={onEdit}>ویرایش مشخصات درخواست</Button>}</Panel>}{show('areas') && <Panel title="مناطق انتخابی">{requestLocation(row) ? <div className="request-area-chips">{[...(Array.isArray(row.district) ? row.district : [row.district]), ...(Array.isArray(row.neighborhood) ? row.neighborhood : [row.neighborhood])].filter(Boolean).map((a, i) => <Chip key={String(a) + i} label={'✓ ' + a}/>)}</div> : <p>محدوده‌ای ثبت نشده است.</p>}</Panel>}{show('budget') && <Panel title="بودجه و متراژ"><dl className="request-summary"><div><dt>بودجه / رهن</dt><dd>{requestBudget(row)}</dd></div>{row.contractType === 'رهن و اجاره' && <div><dt>اجاره ماهانه</dt><dd>{formatRange(row.monthlyRentFrom, row.monthlyRentTo) || 'توافقی'} تومان</dd></div>}<div><dt>متراژ</dt><dd>{requestArea(row)}</dd></div><div><dt>تعداد اتاق</dt><dd>{row.roomCount != null ? Number(row.roomCount).toLocaleString('fa-IR') : 'فرقی نمی‌کند'}</dd></div></dl></Panel>}{show('matches') && <Panel title="فایل‌های منطبق">{filesLoading ? <LinearProgress /> : files.length ? files.map(f => <label className="request-match" key={f.id}><input type="checkbox" aria-label={`انتخاب فایل ${f.id}`} checked={chosen.includes(f.id)} onChange={e => setChosen(ids => e.target.checked ? [...ids, f.id] : ids.filter(id => id !== f.id))}/><FileImage src={typeof f.images?.[0] === 'string' ? f.images[0] : undefined} alt=""/><span><strong>{fileTitle(f)}</strong><small>{f.area?.toLocaleString('fa-IR')} متر — {f.roomCount?.toLocaleString('fa-IR')} اتاق</small></span></label>) : <p>{'برای بررسی گزینه‌ها، تب «فایل‌های منطبق» را باز کنید. نتایج بر اساس مشخصات فایل‌های موجود بررسی می‌شوند.'}</p>}<Button disabled={busy || !chosen.length} variant="outlined" onClick={sendOffers}>ارسال فایل‌های انتخاب‌شده</Button></Panel>}{show('offers') && <Panel title="پیشنهادهای ارسالی">{settings.features.offers !== false && <Button component={Link} to={'/offers?request=' + row.id}>مشاهده پیشنهادها</Button>}</Panel>}{show('follow') && <Panel title="تاریخچهٔ پیگیری">{row.followups?.length ? row.followups.map(n => <div key={n.id} className="request-note"><p>{n.text}</p><small>{estateDate(n.date, true)}</small></div>) : <ListEmptyState compact title="پیگیری‌ای در اطلاعات درخواست موجود نیست."/>}{followAllowed && <Button component={Link} to="/follow-ups" state={followState}>ثبت پیگیری</Button>}</Panel>}{show('appointments') && <Panel title="زمان‌بندی تماس‌ها">{row.appointments?.length ? row.appointments.map(n => <div className="request-note" key={n.id}><p>{n.text}</p><small>{estateDate(n.date, true)}</small></div>) : <ListEmptyState compact title="تماسی برنامه‌ریزی نشده است."/>}</Panel>}{show('notes') && <Panel title="یادداشت‌ها">{notes.length ? notes.map(n => <div className="request-note" key={n.id}><p>{n.text}</p><small>{estateDate(n.date, true)}</small>{manage && <span><Button onClick={() => start('note', n)}>ویرایش</Button></span>}</div>) : <ListEmptyState compact title="یادداشتی ثبت نشده است."/>}{manage && <Button onClick={() => { start('note'); setText(row.internalNote || ''); }}>افزودن / ویرایش یادداشت</Button>}</Panel>}{show('documents') && <Panel title="پیوست‌های درخواست">{row.attachments?.length ? row.attachments.filter(d => safeFileUrl(d.url)).map((d, i) => <Button key={i} component="a" href={safeFileUrl(d.url)!} target="_blank" rel="noopener noreferrer">{d.title}</Button>) : <ListEmptyState compact title="پیوستی ثبت نشده است."/>}</Panel>}</div></main>
 <aside className="request-sidebar"><Panel title="اقدامات سریع"><Stack spacing={1.5}>{manage && <><Button variant="contained" disabled={busy} onClick={onEdit}>ویرایش درخواست</Button><Button onClick={() => setTab('notes')}>ثبت یادداشت</Button>{followAllowed && <Button component={Link} to="/follow-ups" state={followState}>ثبت پیگیری</Button>}<Button onClick={() => setTab('matches')}>ارسال فایل منطبق</Button><Button disabled={busy} color="error" onClick={() => save({ requestStatus: 'بسته شده' })}>بستن درخواست</Button></>}</Stack></Panel><Panel title="خلاصهٔ درخواست"><dl className="request-summary">{[['کد درخواست', requestCode(row)], ['تاریخ ثبت', estateDate(row.created_at)], ['آخرین به‌روزرسانی', estateDate(row.updated_at)], ['کارشناس مسئول', row.expertName || 'تعیین نشده'], ['وضعیت فعلی', requestState(row)], ['اولویت', row.priority || 'تعیین نشده']].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></Panel>{manage && <Panel title="وضعیت نهایی"><RadioGroup value={status} onChange={e => setStatus(e.target.value)}>{requestStates.map(state => <FormControlLabel key={state} value={state} control={<Radio size="small"/>} label={state}/>)}</RadioGroup><Button variant="contained" fullWidth disabled={busy || status === requestState(row)} onClick={() => save({ requestStatus: status })}>ثبت وضعیت نهایی</Button></Panel>}</aside></div></DialogContent></Dialog>
 <Dialog open={full} onClose={() => setFull(false)} maxWidth="lg" fullWidth><DialogTitle>تصویر مرجع درخواست<Button onClick={() => setFull(false)} sx={{ float: 'left' }}>بستن تصویر</Button></DialogTitle><DialogContent><FileImage className="file-fullscreen-image" src={images[active]} alt={requestTitle(row)}/></DialogContent></Dialog>
 <Dialog open={!!action} onClose={() => !busy && setAction('')} fullWidth maxWidth="sm"><DialogTitle>{action === 'follow' ? 'ثبت پیگیری' : action === 'contact' ? 'برنامه‌ریزی تماس' : 'یادداشت درخواست'}</DialogTitle><form onSubmit={add}><DialogContent>{error && <Alert severity="error">{error}</Alert>}<Stack spacing={2}><Field required multiline minRows={3} label="متن" value={text} onChange={e => setText(e.target.value)}/>{action === 'contact' && <Field required type="datetime-local" label="زمان تماس" value={date} onChange={e => setDate(e.target.value)}/>}</Stack></DialogContent><DialogActions><Button disabled={busy} onClick={() => setAction('')}>انصراف</Button><Button variant="contained" type="submit" disabled={busy}>ذخیره</Button></DialogActions></form></Dialog>
 </>;
}
