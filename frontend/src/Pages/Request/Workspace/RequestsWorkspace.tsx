import {HeroActions} from '../../../Components/Workspace/HeroActions'
import {ListEmptyState} from '../../../Components/EmptyState/ListEmptyState'
import {FilterPanel} from '../../../Components/Filter/FilterPanel'
import {PanelPagination as Pagination} from '../../../Components/Pagination/PanelPagination'
import {geographyEnabled, geographyLabels, geographyLevels, geographyPatch, useGeographyFilters} from '../../../Components/Location/useGeographyFilters'
import {useContext, useEffect, useState, useRef} from 'react'
import {useNavigate} from 'react-router-dom'
import {useProfileLocationQuery} from '../../../Components/Location/profileLocation'
import {LocationScopeChoice} from '../../../Components/Location/LocationScopeChoice'
import {Alert, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, LinearProgress, MenuItem, Table, TableBody, TableCell, TableContainer, TableHead, TableRow} from '@mui/material'
import AssignmentOutlined from '@mui/icons-material/AssignmentOutlined'
import AddRounded from '@mui/icons-material/AddRounded'
import FileDownloadOutlined from '@mui/icons-material/FileDownloadOutlined'
import {CurrentUserContext} from '../../../Core/CurrentUser'
import {useViewMode} from '../../../Core/useViewMode'
import {estateDate} from '../../../Components/Estate/estateFormat'
import Field from '../../Files/FileInput'
import FileImage from '../../Files/FileImage'
import {PROPERTY_TYPE_OPTIONS} from '../../../Components/PropertyRecordForm/constants'
import RequestCard,{RequestOperations, RequestActions} from './RequestCard'
import RequestDetails from './RequestDetails'
import {RequestRecord, loadRequests, saveRequest, requestCode, requestTitle, requestKind, requestKinds, requestState, requestStates, requestTone, requestLocation, requestArea, requestBudget, filterRequests, numeric} from './requestData'
import '../../Files/filesWorkspace.css'
import './requests.css'
export default function RequestsWorkspace() {
    const [query, setQuery] = useProfileLocationQuery(), navigate = useNavigate(), { user } = useContext(CurrentUserContext), [view, setView] = useViewMode('requests', 'card');
    const [rows, setRows] = useState<RequestRecord[]>([]), [loading, setLoading] = useState(true), [error, setError] = useState(''), [loadError, setLoadError] = useState(''), [notice, setNotice] = useState(''), [retry, setRetry] = useState(0), [selected, setSelected] = useState<number[]>([]), [busy, setBusy] = useState(false), [confirm, setConfirm] = useState<{
        kind: string;
        rows: RequestRecord[];
    } | null>(null), [bulkStatus, setBulkStatus] = useState('در حال بررسی');
    const manage = user.role !== 'superadmin' && (['agency', 'expert', 'user'].includes(user.role)), detailId = Number(query.get('detail')), detail = rows.find(r => r.id === detailId), pageRaw = Number(query.get('page')), page = Number.isSafeInteger(pageRaw) && pageRaw > 0 ? pageRaw : 1, size = [6, 12, 24].includes(Number(query.get('page_size'))) ? Number(query.get('page_size')) : 12;
    const queryKey = query.toString(), values = Object.fromEntries(query), filtered = filterRequests(rows, values), maxPage = Math.max(1, Math.ceil(filtered.length / size)), safePage = Math.min(page, maxPage), shown = filtered.slice((safePage - 1) * size, safePage * size), selectedRows = filtered.filter(r => selected.includes(r.id)), allSelected = !!shown.length && shown.every(r => selected.includes(r.id)), router = useRef({ query, setQuery });
    router.current = { query, setQuery };
    const { options: places, error: geographyError } = useGeographyFilters(values);
    const validation = ['budget', 'area'].some(prefix => values[prefix + 'From'] && values[prefix + 'To'] && Number(values[prefix + 'From']) > Number(values[prefix + 'To'])) ? 'حداکثر بودجه یا متراژ نباید کمتر از حداقل باشد.' : '';
    useEffect(() => { let active = true; setLoading(true); setLoadError(''); loadRequests(() => active, setRows).then(data => { if (active)
        setRows(data); }).catch(e => { if (active) {
        setLoadError(e.response?.data?.message || e.message);
    } }).finally(() => { if (active)
        setLoading(false); }); return () => { active = false; }; }, [retry]);
    useEffect(() => setSelected([]), [queryKey]);
    useEffect(() => { if (!loading && page > maxPage) {
        const next = new URLSearchParams(router.current.query);
        next.set('page', String(maxPage));
        router.current.setQuery(next, { replace: true });
    } }, [loading, page, maxPage]);
    const change = (patch: Record<string, string>) => { const next = new URLSearchParams(query); Object.entries(patch).forEach(([key, value]) => value ? next.set(key, value) : next.delete(key)); next.delete('page'); setQuery(next, { replace: true }); };
    const open = (row: RequestRecord) => { const next = new URLSearchParams(query); next.delete('section'); next.set('detail', String(row.id)); setQuery(next, { replace: true }); }, close = () => { const next = new URLSearchParams(query); next.delete('detail'); next.delete('section'); setQuery(next, { replace: true }); };
    const patch = async (row: RequestRecord, data: Partial<RequestRecord>) => { const saved = await saveRequest(row, data); setRows(values => values.map(r => r.id === row.id ? saved : r)); setNotice('تغییرات درخواست ذخیره شد.'); };
    const actions: RequestActions = { manage: manage && !loading, busy: busy || loading, view: open, edit: r => navigate('/requests/' + r.id), follow: r => { const next = new URLSearchParams(query); next.set('detail', String(r.id)); next.set('section', 'follow'); setQuery(next, { replace: true }); }, close: r => setConfirm({ kind: 'close', rows: [r] }), patch: async (r, p) => { if (busy)
            return; setBusy(true); try {
            await patch(r, p);
        }
        catch (e: any) {
            setError(e.message);
        }
        finally {
            setBusy(false);
        } } };
    const commitBulk = async () => { if (!confirm || busy)
        return; setBusy(true); setError(''); try {
        const data = {requestStatus: confirm.kind === 'close' ? 'بسته شده' : bulkStatus};
        const results = await Promise.allSettled(confirm.rows.map(row => patch(row, data)));
        const failed = confirm.rows.filter((_, i) => results[i].status === 'rejected');
        if (failed.length) {
            setConfirm({...confirm, rows: failed});
            setError(`${failed.length.toLocaleString('fa-IR')} درخواست ذخیره نشد.`);
        } else setConfirm(null);
        setSelected([]);
    }
    catch (e: any) {
        setError(e.message);
    }
    finally {
        setBusy(false);
    } };
    const exportRows = async () => { setBusy(true); try {
        const { Workbook } = await import('exceljs'), { saveAs } = await import('file-saver'), book = new Workbook(), sheet = book.addWorksheet('درخواست‌های ملکی');
        sheet.views = [{ rightToLeft: true }];
        sheet.addRow(['کد درخواست', 'عنوان', 'متقاضی', 'نوع', 'موقعیت', 'حداقل متراژ', 'حداکثر متراژ', 'بودجه', 'وضعیت', 'کارشناس', 'تاریخ ثبت']);
        (selectedRows.length ? selectedRows : filtered).forEach(r => sheet.addRow([requestCode(r), requestTitle(r), r.requesterName || r.customerName, requestKind(r), requestLocation(r), r.areaFrom, r.areaTo, requestBudget(r), requestState(r), r.expertName, estateDate(r.created_at)]));
        sheet.columns.forEach(c => c.width = 25);
        sheet.getRow(1).font = { bold: true };
        saveAs(new Blob([await book.xlsx.writeBuffer()]), 'درخواست‌ها.xlsx');
    }
    catch (e: any) {
        setError(e.message);
    }
    finally {
        setBusy(false);
    } };
    const options = (key: string) => Array.from(new Set(rows.flatMap(r => Array.isArray(r[key]) ? r[key] : [r[key]]).filter(Boolean).map(String)));
    const placeOptions = (level: typeof geographyLevels[number]) => {
        const names = places[level] || [];
        return Array.from(new Set([values[level], ...names].filter(Boolean)));
    };
    const select = (key: string, label: string, choices: string[], disabled = false, update = (value: string) => change({ [key]: value })) => <Field key={key} select disabled={disabled} label={label} value={values[key] || ''} SelectProps={{ native: true }} onChange={e => update(e.target.value)}><option value="">همه</option>{choices.map(value => <option key={value} value={value}>{value}</option>)}</Field>;
    const range = (prefix: string, label: string) => <div className="file-filter-range"><span className="file-range-label">{label}</span><div className="file-range-inputs">{['From', 'To'].map((suffix, i) => <Field key={suffix} placeholder={i ? 'تا' : 'از'} value={values[prefix + suffix] || ''} inputProps={{ 'aria-label': `${i ? 'حداکثر' : 'حداقل'} ${prefix === 'budget' ? 'بودجه' : 'متراژ'}`, inputMode: 'numeric' }} onChange={e => change({ [prefix + suffix]: numeric(e.target.value) })}/>)}</div></div>;
    const stats = [['کل درخواست‌ها', rows.length, 'blue'], ['درخواست‌های باز', rows.filter(r => !requestState(r).includes('بسته') && !requestState(r).includes('نتیجه')).length, 'green'], ['در حال بررسی', rows.filter(r => requestState(r).includes('بررسی')).length, 'amber'], ['منطبق با فایل', rows.filter(r => r.matchedIds?.length).length, 'purple'], ['بسته‌شده', rows.filter(r => requestState(r).includes('بسته') || requestState(r).includes('نتیجه')).length, 'pink']] as const;
    return <div className="files-workspace requests-workspace"><header className="files-hero" style={{ '--files-hero-image': "url('/assets/estate-hero-v1.webp')" } as React.CSSProperties}><div className="files-hero-title"><span><AssignmentOutlined /></span><div><h1>مدیریت درخواست‌ها</h1><p>ثبت، بررسی و پیگیری نیازهای ملکی متقاضیان</p></div></div><HeroActions className="files-hero-actions">{manage && <Button variant="contained" startIcon={<AddRounded />} onClick={() => navigate('/requests/create')}>ثبت درخواست جدید</Button>}<Button variant="outlined" disabled={busy || loading || !filtered.length} startIcon={<FileDownloadOutlined />} onClick={exportRows}>خروجی اکسل</Button></HeroActions></header>

 <section className="files-stats" aria-label="آمار درخواست‌ها">{stats.map(([label, value, tone]) => <div key={label} className={`file-stat is-${tone}`}><span className="file-stat-icon"><AssignmentOutlined /></span><div><span>{label}</span><strong>{loading ? '—' : label === 'منطبق با فایل' && !rows.some(r => r.matchedIds) ? '—' : value.toLocaleString('fa-IR')}</strong><small>{'در محدودهٔ دسترسی شما'}</small></div></div>)}</section>
 <div className="files-view-bar"><div className="files-contract-tabs" role="group" aria-label="نوع درخواست">{['', ...requestKinds].map(kind => <button key={kind} type="button" aria-pressed={(values.kind || '') === kind} onClick={() => change({ kind })}>{kind || 'همه درخواست‌ها'}</button>)}</div></div>
 <FilterPanel onRefresh={() => setRetry(value => value + 1)} refreshing={loading} view={{ value: view, onChange: value => setView(value as 'card' | 'list') }} onReset={() => setQuery(new URLSearchParams({}))}><div className="file-filter-grid"><LocationScopeChoice values={values} onChange={change}/><Field label="جستجوی درخواست" placeholder="عنوان، متقاضی یا محله…" value={values.search || ''} onChange={e => change({ search: e.target.value })}/><Field label="کد درخواست" placeholder="مثلاً REQ-910001" value={values.code || ''} onChange={e => change({ code: numeric(e.target.value) })}/>{geographyLevels.map(level => select(level, geographyLabels[level], placeOptions(level), !geographyEnabled(level, values), value => change(geographyPatch(level, value))))}{select('propertyType', 'نوع ملک', PROPERTY_TYPE_OPTIONS)}{range('budget', 'بازهٔ بودجه / رهن (تومان)')}{range('area', 'بازهٔ متراژ (متر مربع)')}{select('roomCount', 'تعداد اتاق', ['0', '1', '2', '3', '4', '5', '6'])}{select('state', 'وضعیت درخواست', Array.from(new Set([...requestStates, ...options('requestStatus')])))}{select('priority', 'اولویت', ['فوری', 'بالا', 'متوسط'])}{select('requesterName', 'متقاضی', options('requesterName'))}{select('expertName', 'کارشناس مسئول', options('expertName'))}<Field select disabled={!rows.some(r => Array.isArray(r.matchedIds))} helperText={!rows.some(r => Array.isArray(r.matchedIds)) ? 'اطلاعات انطباق در داده‌های فهرست موجود نیست.' : undefined} label="فایل منطبق" value={values.matched || ''} onChange={e => change({ matched: e.target.value })}><MenuItem value="">همه</MenuItem><MenuItem value="yes">دارای فایل منطبق</MenuItem><MenuItem value="no">بدون فایل منطبق</MenuItem></Field><Field select label="مرتب‌سازی" value={values.ordering || 'newest'} onChange={e => change({ ordering: e.target.value })}><MenuItem value="newest">جدیدترین ثبت</MenuItem><MenuItem value="oldest">قدیمی‌ترین ثبت</MenuItem></Field></div></FilterPanel>
 {geographyError && <Alert severity="warning">{geographyError}</Alert>}{loadError && <Alert severity="error" action={<Button onClick={() => setRetry(v => v + 1)}>تلاش مجدد</Button>}>{loadError}</Alert>}{validation && <Alert severity="error">{validation}</Alert>}{error && !confirm && <Alert severity="error" action={<Button onClick={() => setRetry(v => v + 1)}>تلاش مجدد</Button>}>{error}</Alert>}{notice && <Alert severity="success" onClose={() => setNotice('')}>{notice}</Alert>}
 {view === 'list' && <div className="file-bulk-bar"><span><Checkbox disabled={loading || !shown.length} checked={allSelected} indeterminate={!!selected.length && !allSelected} inputProps={{ 'aria-label': 'انتخاب همه درخواست‌های صفحه' }} onChange={() => setSelected(allSelected ? [] : shown.map(r => r.id))}/>عملیات دسته‌جمعی</span>{manage && <><Button disabled={!selectedRows.length || busy || loading} onClick={() => setConfirm({ kind: 'status', rows: selectedRows })}>تغییر وضعیت</Button><Button disabled={!selectedRows.length || (selectedRows.length !== 1) || busy || loading} onClick={() => actions.edit(selectedRows[0])}>انتساب کارشناس</Button></>}<small>{selected.length.toLocaleString('fa-IR')} درخواست انتخاب شده</small></div>}
 {loading && <LinearProgress aria-label="دریافت درخواست‌ها"/>}
 {validation || (loading && !shown.length) ? null : !shown.length ? !loadError && <ListEmptyState title="درخواستی با این فیلترها پیدا نشد." description="عبارت جستجو یا فیلترها را تغییر دهید تا درخواست‌های ثبت‌شده را ببینید."/> : view === 'card' ? <div className="property-files-grid property-files-grid--requests">{shown.map(row => <RequestCard key={row.id} row={row} actions={actions}/>)}</div> : <TableContainer className="property-files-table"><Table size="small"><TableHead><TableRow><TableCell /><TableCell>عنوان درخواست</TableCell>{['کد درخواست', 'وضعیت', 'نوع درخواست', 'نوع ملک', 'موقعیت موردنظر', 'بودجه', 'متراژ', 'تعداد اتاق', 'متقاضی', 'کارشناس مسئول', 'تاریخ ثبت', 'فایل‌های منطبق', 'عملیات'].map(h => <TableCell key={h}>{h}</TableCell>)}</TableRow></TableHead><TableBody>{shown.map(row => <TableRow key={row.id} selected={selected.includes(row.id)}><TableCell padding="checkbox"><Checkbox checked={selected.includes(row.id)} inputProps={{ 'aria-label': `انتخاب ${requestCode(row)}` }} onChange={() => setSelected(ids => ids.includes(row.id) ? ids.filter(id => id !== row.id) : [...ids, row.id])}/></TableCell><TableCell><button className="file-table-title" onClick={() => open(row)}>{row.images?.[0] && <FileImage src={String(row.images[0])} alt=""/>}<strong>{requestTitle(row)}</strong></button></TableCell><TableCell>{requestCode(row)}</TableCell><TableCell><span className={`file-status is-${requestTone(row)}`}>{requestState(row)}</span></TableCell><TableCell>{requestKind(row)}</TableCell><TableCell>{row.propertyType || '—'}</TableCell><TableCell>{requestLocation(row) || '—'}</TableCell><TableCell className="file-table-price">{requestBudget(row)}</TableCell><TableCell>{requestArea(row)}</TableCell><TableCell>{row.roomCount?.toLocaleString('fa-IR') ?? '—'}</TableCell><TableCell>{row.requesterName || row.customerName || '—'}</TableCell><TableCell>{row.expertName || 'تعیین نشده'}</TableCell><TableCell>{estateDate(row.created_at)}</TableCell><TableCell>{row.matchedIds?.length.toLocaleString('fa-IR') ?? '—'}</TableCell><TableCell><RequestOperations compact row={row} actions={actions}/></TableCell></TableRow>)}</TableBody></Table></TableContainer>}
 <Pagination total={filtered.length} pageSize={size} itemLabel="درخواست" pageSizeOptions={[6, 12, 24]} disabled={loading} summary={loading ? 'در حال تکمیل فهرست…' : undefined} onPageSizeChange={value => change({ page_size: String(value) })} page={safePage} count={maxPage} onChange={(_, p) => { const next = new URLSearchParams(query); next.set('page', String(p)); setQuery(next, { replace: true }); }}/>
 {detail && <RequestDetails key={detail.id} row={detail} initialTab={query.get('section') || 'all'} manage={manage && !loading} onClose={close} onEdit={() => actions.edit(detail)} onSave={data => patch(detail, data)}/>}{!loading && query.has('detail') && !detail && <Alert severity="warning" action={<Button onClick={close}>بستن</Button>}>درخواست موردنظر در فهرست قابل دسترسی پیدا نشد.</Alert>}

 <Dialog open={!!confirm} onClose={() => !busy && setConfirm(null)} fullWidth maxWidth="sm"><DialogTitle>تغییر وضعیت درخواست</DialogTitle><DialogContent><p>{confirm?.rows.length.toLocaleString('fa-IR')} درخواست انتخاب شده است.</p>{error && <Alert severity="error">{error}</Alert>}{confirm?.kind === 'status' && <Field select label="وضعیت جدید" value={bulkStatus} onChange={e => setBulkStatus(e.target.value)}>{requestStates.map(s => <MenuItem key={s} value={s}>{s}</MenuItem>)}</Field>}</DialogContent><DialogActions><Button disabled={busy} onClick={() => setConfirm(null)}>انصراف</Button><Button variant="contained" disabled={busy} onClick={commitBulk}>تأیید</Button></DialogActions></Dialog>
 </div>;
}
