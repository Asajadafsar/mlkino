import FeaturedPropertyControl from '../../Components/FeaturedProperty/FeaturedPropertyControl'
import {ListEmptyState} from '../../Components/EmptyState/ListEmptyState'
import PrivateFileDocuments from './PrivateFileDocuments'
import {recordedTechnicalFields} from '../../Components/PropertyRecordForm/steps/FileTechnicalFields'
import FileImage from './FileImage'
import {useContext, useEffect, useMemo, useState} from 'react'
import {useNavigate} from 'react-router-dom'
import {Alert, Avatar, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, LinearProgress, MenuItem, Stack, Tab, Tabs, Typography} from '@mui/material'
import CloseRounded from '@mui/icons-material/CloseRounded'
import FavoriteBorder from '@mui/icons-material/FavoriteBorder'
import Favorite from '@mui/icons-material/Favorite'
import ShareOutlined from '@mui/icons-material/ShareOutlined'
import PrintOutlined from '@mui/icons-material/PrintOutlined'
import EditOutlined from '@mui/icons-material/EditOutlined'
import Inventory2Outlined from '@mui/icons-material/Inventory2Outlined'
import EventAvailableOutlined from '@mui/icons-material/EventAvailableOutlined'
import NoteAltOutlined from '@mui/icons-material/NoteAltOutlined'
import PhoneOutlined from '@mui/icons-material/PhoneOutlined'
import PlaceOutlined from '@mui/icons-material/PlaceOutlined'
import CheckRounded from '@mui/icons-material/CheckRounded'
import ApartmentOutlined from '@mui/icons-material/ApartmentOutlined'
import ZoomOutMap from '@mui/icons-material/ZoomOutMap'
import {CurrentUserContext} from '../../Core/CurrentUser'
import {useFileFavorites, updateFile, archiveFile, fileVisits} from './fileData'
import TextField from './FileInput'
import {STATUS_OPTIONS} from '../../Components/PropertyRecordForm/constants'
import {estateDate} from '../../Components/Estate/estateFormat'
import {ScheduleVisitButton} from '../Workflows/ScheduleVisitButton'
import {useDerivedPropertyInfo} from './PropertyCard/propertyCardUtils'
import {FileRecord, errorText, fileTitle, fileCode, fileStatus, fileTone, fileShareUrl, safeFileUrl} from './filePresentation'
import './filesWorkspace.css'
const number = (value: unknown) => value === undefined || value === null || value === '' ? 'ثبت نشده' : Number.isFinite(Number(value)) ? Number(value).toLocaleString('fa-IR', { useGrouping: false }) : String(value);
function Panel({ title, children, id }: {
    title: string;
    children: React.ReactNode;
    id?: string;
}) { return <section id={id} className="file-detail-panel"><h3>{title}</h3><div>{children}</div></section>; }
function Contact({ title, name, phone }: {
    title: string;
    name?: string;
    phone?: string;
}) { const digits = (phone || '').replace(/[^0-9+]/g, ''); return <section className="file-contact"><h3>{title}</h3><div><Avatar>{name?.slice(0, 1) || '؟'}</Avatar><strong>{name || 'ثبت نشده'}</strong></div>{phone ? <><span dir="ltr">{phone}</span>{digits && <Button component="a" href={'tel:' + digits} size="small" startIcon={<PhoneOutlined />}>تماس</Button>}</> : <small>شماره‌ای ثبت نشده است.</small>}</section>; }
export default function FileDetailDialog({ open, onClose, item, onUpdated, onEdit }: {
    open: boolean;
    onClose: () => void;
    item: Partial<FileRecord>;
    onEdit?: (file: FileRecord) => void;
    onUpdated?: (file?: FileRecord) => void;
}) {
    const navigate = useNavigate(), { user } = useContext(CurrentUserContext), { ids, toggle, loading: favoriteLoading } = useFileFavorites(), [file, setFile] = useState<FileRecord>({ ...item, id: item.id || 0 }), [tab, setTab] = useState('main'), [active, setActive] = useState(0), [fullscreen, setFullscreen] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState(''), [noteOpen, setNoteOpen] = useState(false), [note, setNote] = useState(''), [archiveOpen, setArchiveOpen] = useState(false), [share, setShare] = useState(''), [visits, setVisits] = useState<any[]>([]), [visitsBusy, setVisitsBusy] = useState(false), [visitError, setVisitError] = useState('');
    useEffect(() => { setFile({ ...item, id: item.id || 0 }); }, [item]);
    useEffect(() => { setTab('main'); setActive(0); setError(''); setNotice(''); setNoteOpen(false); setArchiveOpen(false); setFullscreen(false); setShare(''); }, [item.id, open]);
    const canManage = !!file.id && user.role !== 'superadmin' && ((['agency', 'expert'].includes(user.role) && user.permissions?.can_manage_files !== false));
    const { location, priceMain, priceLabel, priceSecondary, areaText, amenities, specFields, financialFields } = useDerivedPropertyInfo(file);
    const urls = useMemo(() => (file.images || []).map(image => typeof image === 'string' ? safeFileUrl(image) : URL.createObjectURL(image)).filter((url): url is string => !!url), [file.images]);
    useEffect(() => () => urls.forEach(url => { if (url.startsWith('blob:'))
        URL.revokeObjectURL(url); }), [urls]);
    useEffect(() => { if (tab !== 'visits' || !open)
        return; let live = true; setVisitsBusy(true); setVisitError(''); fileVisits({ id: file.id }).then(rows => { if (live)
        setVisits(rows); }).catch(e => { if (live)
        setVisitError(errorText(e)); }).finally(() => { if (live)
        setVisitsBusy(false); }); return () => { live = false; }; }, [tab, open, file.id]);
    const patch = async (data: Partial<FileRecord>) => { if (busy)
        return; setBusy(true); setError(''); try {
        const saved = await updateFile(file, data);
        setFile(old => ({ ...old, ...saved }));
        setNotice('تغییرات ذخیره شد.');
        onUpdated?.(saved);
        setNoteOpen(false);
    }
    catch (e) {
        setError(errorText(e));
    }
    finally {
        setBusy(false);
    } };
    const favorite = async () => { if (busy)
        return; setBusy(true); try {
        await toggle(file.id);
    }
    catch (e) {
        setError(errorText(e));
    }
    finally {
        setBusy(false);
    } };
    const shareFile = async () => { const text = fileTitle(file) + '\n' + fileShareUrl(file); try {
        if (!navigator.clipboard)
            throw new Error();
        await navigator.clipboard.writeText(text);
        setNotice('پیوند فایل کپی شد.');
    }
    catch {
        setShare(text);
    } };
    const archive = async () => { if (busy)
        return; setBusy(true); setError(''); try {
        const saved = await archiveFile(file);
        setFile(saved);
        setArchiveOpen(false);
        onUpdated?.(saved);
        setNotice('وضعیت بایگانی به‌روزرسانی شد.');
    }
    catch (e) {
        setError(errorText(e));
    }
    finally {
        setBusy(false);
    } };
    const edit = () => { go('/files/' + file.id); };
    const reserve = () => { if (!file.archived) go('/visits?property=' + file.id); };
    const go = (path: string) => { onClose(); navigate(path); };
    const lat = Number(file.latitude), lon = Number(file.longitude), hasMap = file.latitude != null && file.longitude != null && Number.isFinite(lat) && Number.isFinite(lon) && lat >= 24 && lat <= 40 && lon >= 44 && lon <= 64, mapUrl = `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=16/${lat}/${lon}`;
    const documents = Object.entries(file.external_links || {}).filter(([key, url]) => !['virtual_tour', 'other'].includes(key) && safeFileUrl(url)), mediaLinks = [file.virtualTourUrl, file.otherLink, ...Object.values(file.virtualTourLink || {}), file.external_links?.virtual_tour, file.external_links?.other].filter((url): url is string => !!url && !!safeFileUrl(url));
    const publication = { published: 'منتشر شده', draft: 'پیش‌نویس', pending: 'در انتظار انتشار', rejected: 'رد شده' }[file.publication_state || ''] || 'ثبت نشده';
    const facts = [['نوع ملک', file.propertyType], ...(file.landUse ? [['کاربری زمین', file.landUse]] : []), ['نوع معامله', file.contractType], ['متراژ', areaText], ['تعداد اتاق', file.roomCount != null ? number(file.roomCount) + ' اتاق' : undefined], ['طبقه', file.floor != null ? number(file.floor) + (file.totalFloor ? ' از ' + number(file.totalFloor) : '') : undefined], ['سال ساخت', file.buildYear ? number(file.buildYear) : undefined], ['پارکینگ', file.amenities ? (amenities.includes('پارکینگ') ? 'دارد' : 'ندارد') : undefined], ['آسانسور', file.amenities ? (amenities.includes('آسانسور') ? 'دارد' : 'ندارد') : undefined], ['انباری', file.amenities ? (amenities.includes('انباری') ? 'دارد' : 'ندارد') : undefined], ['نوع سند', file.documentTypeOther || file.documentType], ['وضعیت تصرف', file.occupancyStatus], ['قیمت هر متر', file.pricePerMeter != null ? Number(file.pricePerMeter).toLocaleString('fa-IR') + ' تومان' : undefined]];
    const basic = <Panel title="اطلاعات اصلی فایل"><div className="file-detail-facts">{facts.filter(([, value]) => value).map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div></Panel>;
    const technical = [...specFields, ...financialFields, ...recordedTechnicalFields(file)].filter(field => field.value !== undefined && field.value !== null && field.value !== '');
    const map = <Panel title="آدرس و موقعیت ملک"><p className="file-detail-address">{[file.province, location, file.address].filter(Boolean).join('، ') || 'آدرس ثبت نشده است.'}</p>{hasMap ? <><iframe className="file-detail-map" title="موقعیت ملک روی نقشه" loading="lazy" src={`https://www.openstreetmap.org/export/embed.html?bbox=${lon - .006}%2C${lat - .004}%2C${lon + .006}%2C${lat + .004}&layer=mapnik&marker=${lat}%2C${lon}`}/><Button component="a" href={mapUrl} target="_blank" rel="noopener noreferrer" fullWidth startIcon={<PlaceOutlined />}>مشاهده روی نقشه</Button></> : <div className="file-no-map"><PlaceOutlined /><span>موقعیت دقیق روی نقشه ثبت نشده است.</span></div>}</Panel>;
    const features = <Panel title="امکانات و ویژگی‌های ویژه"><div className="file-detail-amenities">{amenities.length ? amenities.map(a => <span key={a}><CheckRounded />{a}</span>) : <ListEmptyState compact title="امکاناتی ثبت نشده است."/>}</div></Panel>;
    const description = <Panel title="توضیحات فایل"><p className="file-detail-description">{file.description || 'توضیحاتی برای این فایل ثبت نشده است.'}</p>{file.strongPoint && <p className="file-detail-description"><strong>نقطه قوت: </strong>{file.strongPoint}</p>}</Panel>;
    const history = <Panel title="رویدادهای ثبت فایل"><ol className="file-detail-timeline">{file.updated_at && <li><strong>آخرین به‌روزرسانی فایل</strong><span>{estateDate(file.updated_at, true)}</span></li>}{file.created_at && <li><strong>ثبت فایل ملکی</strong><span>{estateDate(file.created_at, true)}</span></li>}{!file.created_at && !file.updated_at && <li>رویدادی در اطلاعات این فایل موجود نیست.</li>}</ol></Panel>;
    const docs = <Panel title={`اسناد و مدارک (${documents.length.toLocaleString('fa-IR')} مورد)`}>{documents.length ? documents.map(([key, url]) => <Button key={key} component="a" href={safeFileUrl(url)!} target="_blank" rel="noopener noreferrer" fullWidth>{key}</Button>) : <ListEmptyState compact title="سند یا مدرکی در اطلاعات فایل ثبت نشده است."/>}</Panel>;
    return <><Dialog open={open} onClose={() => !busy && onClose()} fullWidth maxWidth="xl" scroll="paper" PaperProps={{ className: 'file-details-paper' }} aria-labelledby="file-detail-title"><header className="file-detail-hero"><div><span className="file-detail-code">کد فایل: {fileCode(file)}</span><h2 id="file-detail-title">{fileTitle(file)} — {file.contractType || 'ملک'}</h2><p><PlaceOutlined />{location || 'موقعیت ثبت نشده'}</p></div><div className="file-detail-hero-tags"><Chip label={file.contractType || 'ثبت شده'}/><Chip label={file.propertyType || 'ملک'}/><span className={`file-status is-${fileTone(file)}`}>{fileStatus(file)}</span><IconButton disabled={busy} onClick={onClose} aria-label="بستن جزئیات فایل"><CloseRounded /></IconButton></div></header><DialogContent className="file-detail-scroll">{error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}{notice && <Alert severity="success" onClose={() => setNotice('')}>{notice}</Alert>}<div className="file-detail-layout"><main className="file-detail-main"><section className="file-detail-gallery-panel"><div className={`file-detail-gallery has-${Math.min(3, urls.length)}-images`}>{urls.length ? <><div className="file-gallery-thumbs">{urls.map((url, i) => <button type="button" key={url + i} aria-label={`انتخاب تصویر ${(i + 1).toLocaleString('fa-IR')}`} aria-pressed={active === i} onClick={() => setActive(i)}><FileImage src={url} alt=""/></button>)}</div><button className="file-gallery-main" type="button" onClick={() => setFullscreen(true)} aria-label="بزرگ‌نمایی تصویر ملک"><FileImage src={urls[active] || urls[0]} alt={fileTitle(file)}/><span><ZoomOutMap />{(active + 1).toLocaleString('fa-IR')} / {urls.length.toLocaleString('fa-IR')}</span></button>{urls.map((url, i) => ({ url, i })).filter(image => image.i !== active).slice(0, 2).map(({ url, i }) => <button className="file-gallery-extra" type="button" key={i} aria-label={`مشاهده تصویر ${i + 1}`} onClick={() => { setActive(i); setFullscreen(true); }}><FileImage src={url} alt="نمای ملک"/></button>)}</> : <div className="file-gallery-empty"><ApartmentOutlined /><span>تصویری برای این ملک ثبت نشده است.</span></div>}</div><div className="file-detail-gallery-actions"><Button disabled={busy || favoriteLoading || !file.id} onClick={favorite} startIcon={ids.has(file.id) ? <Favorite color="error"/> : <FavoriteBorder />}>{ids.has(file.id) ? 'حذف از علاقه‌مندی' : 'علاقه‌مندی'}</Button><Button onClick={shareFile} startIcon={<ShareOutlined />}>اشتراک</Button><Button onClick={() => { const previous = tab; setTab('main'); window.addEventListener('afterprint', () => setTab(previous), { once: true }); requestAnimationFrame(() => requestAnimationFrame(() => window.print())); }} startIcon={<PrintOutlined />}>چاپ</Button><span>وضعیت انتشار</span><Chip size="small" label={publication} color={file.publication_state === 'published' ? 'success' : 'default'}/></div></section>
 <Tabs className="file-detail-tabs" value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" scrollButtons="auto" aria-label="بخش‌های جزئیات ملک">{[['main', 'اطلاعات اصلی'], ['technical', 'مشخصات فنی'], ['amenities', 'امکانات و ویژگی‌ها'], ['location', 'آدرس و موقعیت'], ['media', 'تصاویر و ویدیو'], ['owner', 'مالک'], ['expert', 'کارشناس'], ['documents', 'اسناد و مدارک'], ['visits', 'بازدیدها'], ['notes', 'یادداشت‌ها و پیگیری']].map(([value, label]) => <Tab key={value} value={value} label={label}/>)}</Tabs>
 <div className="file-detail-panels">{tab === 'main' && <>{basic}{map}{description}{features}{history}{(canManage) && docs}{open && canManage && <Panel title="مدارک خصوصی"><PrivateFileDocuments key={file.id} propertyId={file.id}/></Panel>}</>}{tab === 'technical' && <><Panel title="مشخصات فنی">{!technical.length && <p>مشخصات فنی برای این فایل وارد نشده است.</p>}<div className="file-detail-facts">{technical.map(f => <div key={f.label}><span>{f.label}</span><strong>{f.value}</strong></div>)}</div></Panel>{basic}</>}{tab === 'amenities' && features}{tab === 'location' && map}{tab === 'media' && <Panel title="تصاویر و لینک‌های رسانه"><div className="file-media-grid">{urls.map((url, i) => <button key={url + i} type="button" onClick={() => { setActive(i); setFullscreen(true); }}><FileImage src={url} alt={`تصویر ${(i + 1).toLocaleString('fa-IR')} ملک`}/></button>)}</div>{!urls.length && <p>تصویری ثبت نشده است.</p>}{mediaLinks.map((url, i) => <Button key={url + i} component="a" href={safeFileUrl(url)!} target="_blank" rel="noopener noreferrer">مشاهده رسانه {(i + 1).toLocaleString('fa-IR')}</Button>)}</Panel>}{tab === 'owner' && <Panel title="اطلاعات مالک"><Contact title="مالک" name={file.ownerName} phone={file.ownerPhone}/>{file.ownerPhone2 && <Typography dir="ltr">{file.ownerPhone2}</Typography>}{file.ownerJob && <Typography>شغل: {file.ownerJob}</Typography>}</Panel>}{tab === 'expert' && <Panel title="کارشناس و دفتر املاک"><Contact title="کارشناس مسئول" name={file.expertName} phone={file.expertPhone}/><Contact title="دفتر املاک" name={file.agencyName} phone={file.agencyPhone}/><Typography>{file.agencyAddress}</Typography></Panel>}{tab === 'documents' && docs}{tab === 'visits' && <Panel title="بازدیدهای مرتبط با فایل">{visitsBusy ? <LinearProgress /> : visitError ? <Alert severity="error">{visitError}</Alert> : visits.length ? visits.map(v => <div className="file-visit-row" key={v.id}><strong>{v.visitor_name || 'متقاضی بازدید'}</strong><span>{estateDate(v.starts_at, true)}</span><span>{({ pending: 'در انتظار', confirmed: 'تأیید شده', approved: 'تأیید شده', completed: 'انجام شده', cancelled: 'لغو شده', rejected: 'رد شده' } as Record<string, string>)[v.status] || v.status}</span></div>) : <ListEmptyState compact title="بازدیدی برای این فایل ثبت نشده است."/>}{user.role !== 'superadmin' && <Button onClick={() => go('/visits?property=' + file.id)}>{file.archived ? 'مشاهده بازدیدهای قبلی' : 'مدیریت و رزرو بازدید'}</Button>}</Panel>}{tab === 'notes' && <>{history}<Panel title="یادداشت داخلی"><p className="file-detail-description">{file.internalNote || 'یادداشتی ثبت نشده است.'}</p>{canManage && <Button onClick={() => { setNote(file.internalNote || ''); setNoteOpen(true); }}>ثبت / ویرایش یادداشت</Button>}</Panel></>}</div></main>
 <aside className="file-detail-sidebar"><FeaturedPropertyControl propertyId={Number(file.id)} onUpdated={featured=>{setFile(current=>({...current,featured}));onUpdated?.({...file,featured})}}/><section className="file-detail-price"><span>{priceLabel || 'قیمت ملک'}</span><strong>{priceMain ? priceMain + ' تومان' : 'توافقی'}</strong>{priceSecondary && <small>{priceSecondary}</small>}<div><span>تعداد اتاق<strong>{file.roomCount != null ? number(file.roomCount) + ' اتاق' : 'ثبت نشده'}</strong></span><span>متراژ<strong>{areaText || 'ثبت نشده'}</strong></span></div></section><div className="file-detail-sidebar-actions">{canManage && <><Button variant="contained" startIcon={<EditOutlined />} onClick={edit}>ویرایش فایل</Button><TextField select label="تغییر وضعیت" size="small" value={file.status || ''} disabled={busy} onChange={e => patch({ status: e.target.value })}><MenuItem value="" disabled>انتخاب وضعیت</MenuItem>{Array.from(new Set([...(file.status ? [file.status] : []), ...STATUS_OPTIONS])).map(status => <MenuItem key={status} value={status}>{status}</MenuItem>)}</TextField></>}{user.role !== 'superadmin' && <Button variant="outlined" disabled={Boolean(file.archived)} startIcon={<EventAvailableOutlined />} onClick={reserve}>رزرو بازدید</Button>}{canManage && !file.archived && user.permissions?.can_manage_visits !== false && <ScheduleVisitButton propertyId={file.id}/>}{canManage && <><Button variant="outlined" startIcon={<NoteAltOutlined />} onClick={() => { setNote(file.internalNote || ''); setNoteOpen(true); }}>ثبت یادداشت</Button><Button variant="outlined" disabled={busy} startIcon={<Inventory2Outlined />} onClick={() => setArchiveOpen(true)}>{file.archived ? 'بازیابی فایل' : 'بایگانی فایل'}</Button></>}</div>{file.archived && <Alert severity="info">برای فایل بایگانی‌شده امکان رزرو بازدید وجود ندارد.</Alert>}<Contact title="مالک" name={file.ownerName} phone={file.ownerPhone}/><Contact title="کارشناس مسئول" name={file.expertName} phone={file.expertPhone}/><section className="file-detail-dates"><h3>عملیات و وضعیت</h3><p><span>تاریخ ثبت</span>{estateDate(file.created_at, true)}</p><p><span>آخرین به‌روزرسانی</span>{estateDate(file.updated_at, true)}</p><p><span>وضعیت انتشار</span>{publication}</p></section></aside></div></DialogContent></Dialog>
 <Dialog open={fullscreen} onClose={() => setFullscreen(false)} fullWidth maxWidth="lg"><DialogTitle><Stack direction="row" alignItems="center" justifyContent="space-between">تصاویر ملک<IconButton aria-label="بستن تصویر" onClick={() => setFullscreen(false)}><CloseRounded /></IconButton></Stack></DialogTitle><DialogContent>{urls.length > 0 && <FileImage className="file-fullscreen-image" src={urls[active] || urls[0]} alt={fileTitle(file)}/>}<Stack direction="row" gap={2} justifyContent="center" mt={2}><Button disabled={urls.length < 2} onClick={() => setActive(i => (i - 1 + urls.length) % urls.length)}>تصویر قبلی</Button><span>{(active + 1).toLocaleString('fa-IR')} / {urls.length.toLocaleString('fa-IR')}</span><Button disabled={urls.length < 2} onClick={() => setActive(i => (i + 1) % urls.length)}>تصویر بعدی</Button></Stack></DialogContent></Dialog>
 <Dialog open={noteOpen} onClose={() => !busy && setNoteOpen(false)} fullWidth maxWidth="sm"><DialogTitle>یادداشت داخلی فایل</DialogTitle><DialogContent><TextField fullWidth multiline minRows={5} label="یادداشت" value={note} onChange={e => setNote(e.target.value)} inputProps={{ maxLength: 10000 }} sx={{ mt: 1 }}/>{error && <Alert severity="error">{error}</Alert>}</DialogContent><DialogActions><Button disabled={busy} onClick={() => setNoteOpen(false)}>انصراف</Button><Button disabled={busy} variant="contained" onClick={() => patch({ internalNote: note })}>ذخیره یادداشت</Button></DialogActions></Dialog>
 <Dialog open={archiveOpen} onClose={() => !busy && setArchiveOpen(false)}><DialogTitle>{file.archived ? 'بازیابی فایل' : 'بایگانی فایل'}</DialogTitle><DialogContent>وضعیت بایگانی این فایل تغییر کند؟{error && <Alert severity="error">{error}</Alert>}</DialogContent><DialogActions><Button disabled={busy} onClick={() => setArchiveOpen(false)}>انصراف</Button><Button disabled={busy} onClick={archive} variant="contained">تأیید</Button></DialogActions></Dialog>

 <Dialog open={!!share} onClose={() => setShare('')} fullWidth maxWidth="sm"><DialogTitle>پیوند اشتراک فایل</DialogTitle><DialogContent><TextField fullWidth multiline value={share} InputProps={{ readOnly: true }} onFocus={e => e.target.select()} inputProps={{ 'aria-label': 'پیوند اشتراک فایل' }}/></DialogContent><DialogActions><Button onClick={() => setShare('')}>بستن</Button></DialogActions></Dialog>
 </>;
}
