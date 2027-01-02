import {HeroActions} from '../../Components/Workspace/HeroActions'
import {canCreatePropertyFile} from '../../Core/AccessControl'
import {usePanelSettings} from '../../Core/PanelSettingsContext'
import {ListEmptyState} from '../../Components/EmptyState/ListEmptyState'
import {PanelPagination as Pagination} from '../../Components/Pagination/PanelPagination'
import {safeFileUrl, fileThumbnail} from './filePresentation'
import FileImage from './FileImage'
import {useContext, useEffect, useState, useRef} from 'react'
import {useNavigate} from 'react-router-dom'
import {useProfileLocationQuery} from '../../Components/Location/profileLocation'
import {Alert, Avatar, Button, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle, LinearProgress, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography} from '@mui/material'
import AddRounded from '@mui/icons-material/AddRounded'
import FileDownloadOutlined from '@mui/icons-material/FileDownloadOutlined'
import LayersOutlined from '@mui/icons-material/LayersOutlined'
import CheckCircleOutline from '@mui/icons-material/CheckCircleOutline'
import AccessTime from '@mui/icons-material/AccessTime'
import Inventory2Outlined from '@mui/icons-material/Inventory2Outlined'
import FavoriteBorder from '@mui/icons-material/FavoriteBorder'
import ApartmentOutlined from '@mui/icons-material/ApartmentOutlined'
import {DataProvider} from '../../Core/DataProvider'
import {CurrentUserContext} from '../../Core/CurrentUser'
import {useFileFavorites, getFile, archiveFile} from './fileData'
import TextField from './FileInput'
import {useViewMode} from '../../Core/useViewMode'
import {estateDate} from '../../Components/Estate/estateFormat'
import {PropertyDetailDialog} from './PropertyCard/PropertyDetailDialog'
import {useDerivedPropertyInfo} from './PropertyCard/propertyCardUtils'
import {validatePropertySearch} from '../../Components/Estate/AdvancedPropertySearch'
import FileCard,{FileOperations, FileHandlers} from './FileCard'
import FileFilters from './FileFilters'
import FileSortMenu from './FileSortMenu'
import {FileRecord, errorText, fileCode, fileTitle, fileStatus, fileTone, fileShareUrl, exportFiles} from './filePresentation'
import './filesWorkspace.css'
const fields = ['search', 'propertyType', 'contractType', 'province', 'county', 'city', 'district', 'neighborhood', 'recordId', 'priceFrom', 'priceTo', 'areaFrom', 'areaTo', 'roomCount', 'buildYear', 'totalFloor', 'floor', 'landUse', 'status', 'creatorRoles', 'ordering', 'page', 'page_size'];
function FileTableRow({ file, selected, onSelect, handlers }: {
    file: FileRecord;
    selected: boolean;
    onSelect: () => void;
    handlers: FileHandlers;
}) { const { location, priceMain, priceSecondary, areaText } = useDerivedPropertyInfo(file), image = fileThumbnail(file, 96); return <TableRow selected={selected}><TableCell padding="checkbox"><Checkbox checked={selected} onChange={onSelect} inputProps={{ 'aria-label': `انتخاب ${fileCode(file)}` }}/></TableCell><TableCell><button className="file-table-title" onClick={() => handlers.onView(file)}>{image ? <FileImage src={image} alt="" loading="lazy"/> : <ApartmentOutlined />}<strong>{fileTitle(file)}</strong></button>{file.featured&&<Chip size="small" color="warning" variant="outlined" label="ویژه"/>}</TableCell><TableCell><span className="file-code-text">{fileCode(file)}</span></TableCell><TableCell><span className={`file-status is-${fileTone(file)}`}>{fileStatus(file)}</span></TableCell><TableCell>{file.propertyType || '—'}</TableCell><TableCell>{file.contractType || '—'}</TableCell><TableCell>{location || '—'}</TableCell><TableCell>{areaText || '—'}</TableCell><TableCell>{file.roomCount != null ? Number(file.roomCount).toLocaleString('fa-IR') : '—'}</TableCell><TableCell><strong className="file-table-price">{priceMain ? priceMain + ' تومان' : 'توافقی'}</strong>{priceSecondary && <small className="file-table-secondary">{priceSecondary}</small>}</TableCell><TableCell>{estateDate(file.created_at)}</TableCell><TableCell><span className="file-table-registrar"><Avatar src={safeFileUrl(file.created_by_avatar) || undefined}>{(file.agencyName || file.expertName || file.created_by_name || '؟').slice(0, 1)}</Avatar>{file.agencyName || file.expertName || file.created_by_name || '—'}</span></TableCell><TableCell><FileOperations file={file} handlers={handlers} compact/></TableCell></TableRow>; }
export default function FilesWorkspace() {
    const [query, setQuery] = useProfileLocationQuery(), navigate = useNavigate(), { user } = useContext(CurrentUserContext);
    const {settings} = usePanelSettings();
    const favorites = useFileFavorites(), [view, setView] = useViewMode('files', 'card');
    const canManage = user.role !== 'superadmin' && ((['agency', 'expert'].includes(user.role) && user.permissions?.can_manage_files !== false));
    const [result, setResult] = useState<{
        results: FileRecord[];
        total_results: number;
        stats?: {
            total: number;
            active: number;
            pending?: number;
            archived?: number;
        };
    }>({ results: [], total_results: 0 }), [loading, setLoading] = useState(true), [error, setError] = useState(''), [listError, setListError] = useState(''), [notice, setNotice] = useState(''), [retry, setRetry] = useState(0), [selected, setSelected] = useState<number[]>([]), [detail, setDetail] = useState<FileRecord | null>(null), [detailError, setDetailError] = useState(''), [detailRetry, setDetailRetry] = useState(0), [archiving, setArchiving] = useState<FileRecord[]>([]), [busy, setBusy] = useState(false), [share, setShare] = useState('');
    const pageValue = Number(query.get('page')), sizeValue = Number(query.get('page_size'));
    const page = Number.isSafeInteger(pageValue) && pageValue > 0 ? pageValue : 1, size = [10, 24, 48].includes(sizeValue) ? sizeValue : 24;
    const values: Record<string, string> = { ...Object.fromEntries(fields.filter(k => query.get(k)).map(k => [k, query.get(k)!])), page: String(page), page_size: String(size) }, key = JSON.stringify(values), detailId = query.get('detail');
    const router = useRef({ query, setQuery });
    router.current = { query, setQuery };
    useEffect(() => {
        let active = true;
        setLoading(true);
        setListError('');
        const filters = JSON.parse(key), validation = validatePropertySearch(filters);
        if (validation) {
            setListError(validation);
            setResult({ results: [], total_results: 0 });
            setLoading(false);
            return;
        }
        const timer = setTimeout(() => { (DataProvider.get<typeof result>('files/', filters)).then(r => { if (!active)
            return; setResult(r.data); const maxPage = Math.max(1, Math.ceil(r.data.total_results / size)); if (page > maxPage) {
            const next = new URLSearchParams(router.current.query);
            next.set('page', String(maxPage));
            router.current.setQuery(next, { replace: true });
        } }).catch(e => { if (active) {
            setListError(errorText(e));
            setResult({ results: [], total_results: 0 });
        } }).finally(() => { if (active)
            setLoading(false); }); }, 180);
        return () => { active = false; clearTimeout(timer); };
    }, [key, retry, page, size]);
    useEffect(() => { setSelected([]); setError(''); setNotice(''); }, [key]);
    useEffect(() => { if (!detailId) {
        setDetail(null);
        setDetailError('');
        return;
    } let active = true; setDetailError(''); const id = Number(detailId); setDetail(previous => previous?.id === id ? previous : null); if (!Number.isSafeInteger(id) || id <= 0) {
        setDetailError('کد فایل معتبر نیست.');
        return;
    } getFile(id).then(file => { if (active)
        setDetail(file); }).catch(e => { if (active) {
        setDetail(null);
        setDetailError(errorText(e));
    } }); return () => { active = false; }; }, [detailId, detailRetry]);
    const change = (patch: Record<string, string>) => { const next = new URLSearchParams(query); Object.entries(patch).forEach(([k, v]) => v ? next.set(k, v) : next.delete(k)); next.delete('page'); setQuery(next, { replace: true }); };
    const selectedRows = result.results.filter(file => selected.includes(file.id)), shown = result.results, allSelected = !!shown.length && shown.every(file => selected.includes(file.id));
    const closeDetail = () => { const next = new URLSearchParams(query); next.delete('detail'); setQuery(next, { replace: true }); setDetail(null); };
    const shareFiles = async (files: FileRecord[]) => { const text = files.map(file => `${fileTitle(file)}\n${fileShareUrl(file)}`).join('\n\n'); try {
        if (!navigator.clipboard)
            throw new Error();
        await navigator.clipboard.writeText(text);
        setNotice('پیوند فایل‌ها کپی شد.');
    }
    catch {
        setShare(text);
    } };
    const handlers: FileHandlers = { canManage, onView: file => { setDetail(file); const next = new URLSearchParams(query); next.set('detail', String(file.id)); setQuery(next, { replace: true }); }, onEdit: file => navigate('/files/' + file.id), onShare: shareFiles, onArchive: files => { setError(''); setArchiving(files); }, onError: setError };
    const archive = async () => { if (busy)
        return; setBusy(true); const results = await Promise.allSettled(archiving.map(file => archiveFile(file))); const failed = results.filter(r => r.status === 'rejected'); if (failed.length) {
        setError(`${failed.length.toLocaleString('fa-IR')} فایل تغییر نکرد. ` + errorText((failed[0] as PromiseRejectedResult).reason));
        setArchiving(archiving.filter((_, i) => results[i].status === 'rejected'));
    }
    else {
        setArchiving([]);
        setNotice('وضعیت بایگانی فایل‌ها به‌روزرسانی شد.');
    } setRetry(r => r + 1); setSelected([]); setBusy(false); };
    const download = async () => { setBusy(true); try {
        await exportFiles(selectedRows.length ? selectedRows : shown);
        setNotice('خروجی اکسل فایل‌های انتخاب‌شده یا صفحهٔ جاری آماده شد.');
    }
    catch (e) {
        setError(errorText(e));
    }
    finally {
        setBusy(false);
    } };
    const stats = [{ label: 'کل فایل‌ها', value: result.stats?.total ?? result.total_results, icon: <LayersOutlined />, tone: 'blue', note: 'در محدوده دسترسی شما' }, { label: 'فایل‌های فعال', value: result.stats?.active ?? shown.filter(f => f.status === 'فعال').length, icon: <CheckCircleOutline />, tone: 'green', note: result.stats ? 'در محدوده دسترسی شما' : 'در این صفحه' }, { label: 'در انتظار بررسی', value: result.stats?.pending ?? shown.filter(f => (f.status || '').includes('انتظار') || (f.status || '').includes('بررسی')).length, icon: <AccessTime />, tone: 'amber', note: 'در این صفحه' }, { label: 'فایل‌های آرشیوشده', value: result.stats?.archived ?? shown.filter(f => f.archived).length, icon: <Inventory2Outlined />, tone: 'purple', note: 'در این صفحه' }, { label: 'علاقه‌مندی‌ها', value: favorites.ids.size, icon: <FavoriteBorder />, tone: 'pink', note: 'فایل‌های ذخیره‌شدهٔ من' }];
    return <div className="files-workspace"><header className="files-hero" style={{ '--files-hero-image': "url('/assets/estate-hero-v1.webp')" } as React.CSSProperties}><div className="files-hero-title"><span><LayersOutlined /></span><div><h1>مدیریت فایل‌های ملکی</h1><p>{user.role === 'superadmin' ? 'مشاهده و جستجوی فایل‌های ثبت‌شده در ملکینو' : 'ایجاد، مشاهده، جستجو و مدیریت حرفه‌ای فایل‌های ملک'}</p></div></div><HeroActions className="files-hero-actions">{canManage && canCreatePropertyFile(user.role, user.permissions, settings.features) && <Button variant="contained" startIcon={<AddRounded />} onClick={() => navigate('/files/create')}>ثبت فایل جدید</Button>}<Button variant="outlined" startIcon={<FileDownloadOutlined />} disabled={busy || loading || !shown.length} onClick={download} title="خروجی فایل‌های انتخاب‌شده یا صفحهٔ جاری">خروجی اکسل</Button></HeroActions></header>

 <section className={`files-stats${view === 'list' ? ' is-list' : ''}`} aria-label="آمار فایل‌ها">{stats.filter(stat => view !== 'list' || stat.tone !== 'pink').map(stat => <div key={stat.label} className={`file-stat is-${stat.tone}`}><span className="file-stat-icon">{stat.icon}</span><div><span>{stat.label}</span><strong>{loading ? '—' : stat.value.toLocaleString('fa-IR')}</strong><small>{stat.note}</small></div></div>)}</section>
 <div className="files-view-bar"><div className="files-contract-tabs" role="group" aria-label="نوع معامله">{[['', 'همه فایل‌ها'], ['فروش', 'فروش'], ['رهن و اجاره', 'اجاره']].map(([value, label]) => <button type="button" key={value} aria-pressed={(values.contractType || '') === value} onClick={() => change({ contractType: value })}>{label}</button>)}</div><FileSortMenu value={values.ordering || '-created_at'} onChange={ordering => change({ ordering })}/></div>
 <FileFilters onRefresh={() => setRetry(value => value + 1)} refreshing={loading} view={{ value: view, onChange: value => setView(value as 'card' | 'list') }} values={values} onChange={change} onReset={() => { const next = new URLSearchParams({}); if (detailId)
        next.set('detail', detailId); setQuery(next, { replace: true }); }}/>{notice && <Alert severity="success" onClose={() => setNotice('')}>{notice}</Alert>}{listError && <Alert severity="error" action={<Button onClick={() => setRetry(r => r + 1)}>تلاش مجدد</Button>}>{listError}</Alert>}{error && !archiving.length && <Alert severity="error" action={<Button onClick={() => setRetry(r => r + 1)}>تلاش مجدد</Button>}>{error}</Alert>}
 {view === 'list' && <div className="file-bulk-bar"><span><Checkbox checked={allSelected} indeterminate={selected.length > 0 && !allSelected} inputProps={{ 'aria-label': 'انتخاب همه فایل‌های صفحه' }} disabled={!shown.length || loading} onChange={() => setSelected(allSelected ? [] : shown.map(f => f.id))}/>عملیات دسته‌جمعی:</span>{canManage && <Button disabled={selectedRows.length !== 1 || loading} onClick={() => handlers.onEdit(selectedRows[0])}>ویرایش</Button>}<Button disabled={!selectedRows.length || loading} onClick={() => shareFiles(selectedRows)}>اشتراک</Button>{canManage && <Button disabled={!selectedRows.length || loading} onClick={() => setArchiving(selectedRows)}>آرشیو / بازیابی</Button>}<small>{selected.length.toLocaleString('fa-IR')} فایل انتخاب شده</small></div>}
 {loading ? <LinearProgress aria-label="دریافت فایل‌ها"/> : !shown.length ? !listError && <ListEmptyState title="فایلی با این جستجو پیدا نشد." description="عبارت جستجو یا فیلترها را تغییر دهید تا فایل‌های ثبت‌شده را ببینید." action={<Button variant="outlined" onClick={() => setQuery(new URLSearchParams({}))}>پاک کردن فیلترها</Button>}/> : view === 'card' ? <div className="property-files-grid property-files-grid--listings">{shown.map(file => <FileCard key={file.id} file={file} handlers={handlers}/>)}</div> : <TableContainer className="property-files-table"><Table size="small"><TableHead><TableRow><TableCell padding="checkbox"><Checkbox checked={allSelected} indeterminate={selected.length > 0 && !allSelected} inputProps={{ 'aria-label': 'انتخاب همه ردیف‌ها' }} onChange={() => setSelected(allSelected ? [] : shown.map(f => f.id))}/></TableCell>{['عنوان فایل', 'کد فایل', 'وضعیت', 'نوع ملک', 'نوع معامله', 'موقعیت', 'متراژ', 'تعداد اتاق', 'قیمت', 'تاریخ ثبت', 'ثبت‌کننده', 'عملیات'].map(label => <TableCell key={label}>{label}</TableCell>)}</TableRow></TableHead><TableBody>{shown.map(file => <FileTableRow key={file.id} file={file} handlers={handlers} selected={selected.includes(file.id)} onSelect={() => setSelected(old => old.includes(file.id) ? old.filter(id => id !== file.id) : [...old, file.id])}/>)}</TableBody></Table></TableContainer>}
 <Pagination total={result.total_results} pageSize={size} itemLabel="فایل" pageSizeOptions={[10, 24, 48]} disabled={loading} onPageSizeChange={value => change({ page_size: String(value) })} page={page} count={Math.max(1, Math.ceil(result.total_results / size))} onChange={(_, p) => { const next = new URLSearchParams(query); next.set('page', String(p)); setQuery(next); }}/>
 {detail && <PropertyDetailDialog key={detail.id} open onClose={closeDetail} item={detail} mode="file" onEdit={file => navigate('/files/' + file.id)} onUpdated={file => { if (file)
        setDetail(file); setRetry(r => r + 1); }}/>}
 <Dialog open={!!detailId && !detail} onClose={closeDetail} fullWidth maxWidth="sm"><DialogTitle>جزئیات فایل</DialogTitle><DialogContent>{detailError ? <Alert severity="error">{detailError}</Alert> : <LinearProgress aria-label="دریافت جزئیات فایل"/>}</DialogContent><DialogActions>{detailError && <Button onClick={() => setDetailRetry(r => r + 1)}>تلاش مجدد</Button>}<Button onClick={closeDetail}>بستن</Button></DialogActions></Dialog>

 <Dialog open={!!archiving.length} onClose={() => !busy && setArchiving([])} fullWidth maxWidth="xs"><DialogTitle>تغییر وضعیت بایگانی</DialogTitle><DialogContent><Typography>{archiving.length.toLocaleString('fa-IR')} فایل برای آرشیو یا بازیابی انتخاب شده است. ادامه می‌دهید؟</Typography>{error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}</DialogContent><DialogActions><Button disabled={busy} onClick={() => setArchiving([])}>انصراف</Button><Button disabled={busy} variant="contained" onClick={archive}>{busy ? 'در حال ثبت…' : 'تأیید'}</Button></DialogActions></Dialog>
 <Dialog open={!!share} onClose={() => setShare('')} fullWidth maxWidth="sm"><DialogTitle>اشتراک فایل‌ها</DialogTitle><DialogContent><TextField fullWidth multiline minRows={5} label="پیوند فایل‌ها" value={share} InputProps={{ readOnly: true }} onFocus={e => e.target.select()}/></DialogContent><DialogActions><Button onClick={() => setShare('')}>بستن</Button></DialogActions></Dialog>
 </div>;
}
