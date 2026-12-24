import {HeroActions} from '../../Components/Workspace/HeroActions'
import {ListEmptyState} from '../../Components/EmptyState/ListEmptyState'
import {useViewPreference} from '../../Core/useViewPreference'
import {PanelPagination as Pagination} from '../../Components/Pagination/PanelPagination'
import {FilterPanel} from '../../Components/Filter/FilterPanel'
import {useEffect, useState} from 'react'
import {Alert, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, LinearProgress, MenuItem} from '@mui/material'
import {Inventory2Outlined, HomeOutlined, AssignmentOutlined, DescriptionOutlined, FolderOutlined, PeopleOutline, Add, Restore, EventOutlined, Search, VisibilityOutlined, ShieldOutlined, InfoOutlined, CalendarMonthOutlined} from '@mui/icons-material'
import api from '../../Core/Request'
import {unpack, workflowError, persianNumber, dateTime} from '../Workflows/workflowClient'
import FileInput from '../Files/FileInput'
import DatePickerFilter from '../../Components/Filter/DatePicker'
import {ArchiveRow, archiveCategory, archiveKey, archiveTitle, archiveDate, filterArchives} from './archiveData'
import '../Files/filesWorkspace.css'
import './archives.css'
const categories = [{ key: 'files', title: 'فایل‌های ملکی', icon: <HomeOutlined /> }, { key: 'requests', title: 'درخواست‌ها', icon: <AssignmentOutlined /> }, { key: 'contracts', title: 'قراردادها', icon: <DescriptionOutlined /> }, { key: 'documents', title: 'اسناد', icon: <FolderOutlined /> }, { key: 'users', title: 'کاربران', icon: <PeopleOutline /> }, { key: 'conversations', title: 'گفتگوها', icon: <PeopleOutline /> }];
const initial = { category: '', search: '', reason: '', actor: '', status: '', from: '', to: '', order: 'newest' };
export function Archives() {
    const [rows, setRows] = useState<ArchiveRow[]>([]), [filters, setFilters] = useState(initial), [loading, setLoading] = useState(true), [error, setError] = useState(''), [notice, setNotice] = useState(''), [retry, setRetry] = useState(0), [view, setView] = useViewPreference<string>('archives', 'list', ['list', 'grid']), [page, setPage] = useState(1), [size, setSize] = useState(10), [selected, setSelected] = useState<string[]>([]), [detail, setDetail] = useState<ArchiveRow | null>(null), [confirm, setConfirm] = useState<{
        kind: 'restore';
        rows: ArchiveRow[];
    } | null>(null), [busy, setBusy] = useState(false), [info, setInfo] = useState(''), [creator, setCreator] = useState(false), [recordId, setRecordId] = useState(''), [recordType, setRecordType] = useState('property');
    useEffect(() => { let active = true; setRows([]); setSelected([]); setLoading(true); setError(''); async function load() { try {
        let all: ArchiveRow[] = [], cursor = 1;
        while (active) {
            const result = unpack<any>(await api.get('workflows/archive/', { params: { page: cursor, page_size: 100 } }));
            all.push(...result.results);
            if (!result.has_more || !result.results.length)
                break;
            cursor++;
        }
        if (active)
            setRows(all);
    }
    catch (e) {
        if (active)
            setError(workflowError(e));
    }
    finally {
        if (active)
            setLoading(false);
    } } void load(); return () => { active = false; }; }, [retry]);
    const change = (key: string, value: string) => { setFilters(f => ({ ...f, [key]: value })); setPage(1); setSelected([]); };
    const invalid = filters.from && filters.to && filters.from > filters.to;
    const filtered = invalid ? [] : filterArchives(rows, filters), pages = Math.max(1, Math.ceil(filtered.length / size)), safePage = Math.min(page, pages), shown = filtered.slice((safePage - 1) * size, safePage * size);
    const selection = rows.filter(r => selected.includes(archiveKey(r)));
    const mutate = async () => { if (!confirm)
        return; setBusy(true); setError(''); let success: string[] = [], failed: string[] = []; for (const row of confirm.rows) {
        try {
            await api.post('workflows/archive/', { entity_type: row.entity_type, id: row.id, archived: false });
            success.push(archiveKey(row));
        }
        catch (e) {
            failed.push(archiveTitle(row) + ': ' + workflowError(e));
        }
    } setRows(old => old.filter(r => !success.includes(archiveKey(r)))); setSelected(old => old.filter(id => !success.includes(id))); setNotice(success.length ? `${persianNumber(success.length)} رکورد بازیابی شد.` : ''); setError(failed.join('؛ ')); setConfirm(null); setBusy(false); };
    const addArchive = async () => { if (!/^[1-9]\d*$/.test(recordId)) {
        setError('شناسه معتبر وارد کنید.');
        return;
    } setBusy(true); setError(''); try {
        await api.post('workflows/archive/', { entity_type: recordType, id: Number(recordId), archived: true });
        setRetry(x => x + 1);
        setCreator(false);
        setRecordId('');
        setNotice('رکورد بایگانی شد.');
    }
    catch (e) {
        setError(workflowError(e));
    }
    finally {
        setBusy(false);
    } };
    const options = (field: 'reason' | 'archived_by' | 'status') => Array.from(new Set(rows.map(r => String(r[field] || '')).filter(Boolean)));
    return <main className="archives-workspace" dir="rtl"><header className="archive-hero" style={{ '--archive-image': "url('/assets/estate-hero-v1.webp')" } as React.CSSProperties}><div className="archive-hero-title"><span><Inventory2Outlined /></span><div><h1>بایگانی</h1><p>مدیریت رکوردهای بایگانی‌شده در بخش‌های ملکینو، جستجو و بازیابی امن اطلاعات آرشیوی</p></div></div><HeroActions className="archive-hero-actions"><Button variant="contained" startIcon={<Add />} onClick={() => setCreator(true)}>بایگانی رکورد</Button><Button variant="outlined" startIcon={<PeopleOutline />} disabled={!selection.length || busy} onClick={() => setConfirm({ kind: 'restore', rows: selection })}>بازیابی گروهی</Button><Button variant="outlined" startIcon={<EventOutlined />} onClick={() => setInfo('زمان‌بندی پاکسازی')}>پاکسازی زمان‌بندی‌شده</Button></HeroActions></header>


 <nav className="archive-tabs" aria-label="دسته‌بندی بایگانی">{categories.map(c => <button key={c.key} aria-pressed={filters.category === c.key} onClick={() => change('category', filters.category === c.key ? '' : c.key)}>{c.icon}<strong>{c.title}</strong><span>{persianNumber(rows.filter(r => archiveCategory(r) === c.key).length)}</span></button>)}</nav>
 {notice && <Alert severity="success" onClose={() => setNotice('')}>{notice}</Alert>}{error && <Alert severity="error" action={<Button onClick={() => setRetry(x => x + 1)}>تلاش مجدد</Button>}>{error}</Alert>}{loading && <LinearProgress aria-label="دریافت بایگانی"/>}
 <FilterPanel onRefresh={() => setRetry(value => value + 1)} refreshing={loading} view={{ value: view === 'grid' ? 'card' : 'list', onChange: value => setView(value === 'card' ? 'grid' : 'list') }} onReset={() => { setFilters(initial); setPage(1); setSelected([]); }}><section className="archive-filters"><div className="archive-toolbar"><FileInput label="جستجو در بایگانی" placeholder="جستجو در بایگانی (عنوان، کد، توضیحات...)" value={filters.search} onChange={e => change('search', e.target.value)} InputProps={{ startAdornment: <Search fontSize="small"/> }}/><div><FileInput select label="مرتب‌سازی" value={filters.order} onChange={e => change('order', e.target.value)}><MenuItem value="newest">تاریخ بایگانی (جدیدترین)</MenuItem><MenuItem value="oldest">تاریخ بایگانی (قدیمی‌ترین)</MenuItem><MenuItem value="title">عنوان رکورد</MenuItem></FileInput></div></div><div className="archive-filter-grid"><div className="archive-date"><DatePickerFilter mode="controlled" item={{ label: 'بایگانی از تاریخ' }} value={filters.from || null} onChange={v => change('from', v || '')}/></div><div className="archive-date"><DatePickerFilter mode="controlled" item={{ label: 'بایگانی تا تاریخ' }} value={filters.to || null} onChange={v => change('to', v || '')}/></div>{[['reason', 'دلیل بایگانی', 'reason'], ['actor', 'بایگانی توسط', 'archived_by'], ['status', 'وضعیت', 'status']].map(([key, title, field]) => <FileInput key={key} select label={title} value={filters[key as keyof typeof filters]} onChange={e => change(key, e.target.value)}><MenuItem value="">همه موارد</MenuItem>{options(field as any).map(v => <MenuItem key={v} value={v}>{v}</MenuItem>)}</FileInput>)}</div>{invalid && <Alert severity="warning">تاریخ پایان باید پس از شروع باشد.</Alert>}</section></FilterPanel>
 <div className="archive-result-info"><InfoOutlined fontSize="small"/><span>{filters.category ? categories.find(c => c.key === filters.category)?.title : 'نمایش رکوردهای بایگانی‌شده در همه ماژول‌ها'}</span><b>{persianNumber(filtered.length)} نتیجه</b></div><div className="archive-select-all"><Checkbox checked={!!shown.length && shown.every(r => selected.includes(archiveKey(r)))} indeterminate={shown.some(r => selected.includes(archiveKey(r))) && !shown.every(r => selected.includes(archiveKey(r)))} onChange={e => setSelected(e.target.checked ? Array.from(new Set([...selected, ...shown.map(archiveKey)])) : selected.filter(id => !shown.some(r => archiveKey(r) === id)))} inputProps={{ 'aria-label': 'انتخاب همه رکوردهای صفحه' }}/>انتخاب همه رکوردهای صفحه {selected.length > 0 && <span>({persianNumber(selected.length)} انتخاب‌شده)</span>}</div>
 <div className={'archive-records ' + (view === 'grid' ? 'is-grid' : '')}>{shown.map(r => <article className="archive-record" key={archiveKey(r)}><div className="archive-record-title"><Checkbox checked={selected.includes(archiveKey(r))} onChange={() => setSelected(ids => ids.includes(archiveKey(r)) ? ids.filter(id => id !== archiveKey(r)) : [...ids, archiveKey(r)])} inputProps={{ 'aria-label': 'انتخاب ' + archiveTitle(r) }}/><span className="archive-record-icon">{categories.find(c => c.key === archiveCategory(r))?.icon || <FolderOutlined />}</span><div><h2>{archiveTitle(r)}</h2><small>{r.city || r.description || 'موقعیت مشخص نشده'}</small></div></div><span className="archive-status">{r.status || r.publication_state || 'بایگانی‌شده'}</span><div className="archive-meta"><span><CalendarMonthOutlined />تاریخ بایگانی</span><strong>{archiveDate(r) ? dateTime(archiveDate(r)).split('،')[0] : 'ثبت نشده'}</strong></div><div className="archive-meta"><span>ماژول / موقعیت</span><strong>{categories.find(c => c.key === archiveCategory(r))?.title || 'گفتگو'} · {r.city || '—'}</strong></div><div className="archive-meta"><span>دلیل بایگانی</span><strong>{r.reason || 'ثبت نشده'}</strong></div><div className="archive-meta"><span>بایگانی توسط</span><strong>{r.archived_by || 'مشخص نشده'}</strong></div><p className="archive-note"><span>یادداشت: </span>{r.note || r.internalNote || 'یادداشتی ثبت نشده است.'}</p><div className="archive-record-actions"><Button variant="contained" disabled={busy} startIcon={<Restore />} onClick={() => setConfirm({ kind: 'restore', rows: [r] })}>بازیابی</Button><Button variant="outlined" startIcon={<VisibilityOutlined />} onClick={() => setDetail(r)}>مشاهده جزئیات</Button></div></article>)}</div>{!loading && !error && !shown.length && <ListEmptyState title="رکوردی با این فیلترها پیدا نشد."/>}
 <Pagination total={filtered.length} pageSize={size} itemLabel="رکورد" pageSizeOptions={[10, 25, 50]} disabled={loading} onPageSizeChange={value => { setSize(value); setPage(1); }} page={safePage} count={pages} onChange={(_, n) => setPage(n)}/>
 <div className="archive-help">{[{ title: 'بازیابی سریع', text: 'رکوردهای مهم را با حفظ اطلاعات از بایگانی خارج کنید.', icon: <Restore />, button: 'آموزش بازیابی از بایگانی' }, { title: 'سیاست نگهداری', text: 'مرور نحوه نگهداری اطلاعات و محدودیت‌های پاکسازی.', icon: <ShieldOutlined />, button: 'مشاهده سیاست‌ها' }, { title: 'پاکسازی زمان‌بندی‌شده', text: 'بررسی امکانات زمان‌بندی پاکسازی داده‌های آرشیوی.', icon: <CalendarMonthOutlined />, button: 'مدیریت پاکسازی' }].map(c => <section key={c.title}><span>{c.icon}</span><div><h3>{c.title}</h3><p>{c.text}</p><Button onClick={() => setInfo(c.title)}>{c.button}</Button></div></section>)}</div>
 <Dialog open={!!confirm} onClose={() => !busy && setConfirm(null)} fullWidth maxWidth="xs"><DialogTitle>بازیابی از بایگانی</DialogTitle><DialogContent>{persianNumber(confirm?.rows.length)} رکورد از بایگانی خارج شود؟ وضعیت انتشار توسط سرویس تعیین می‌شود.</DialogContent><DialogActions><Button disabled={busy} onClick={() => setConfirm(null)}>انصراف</Button><Button disabled={busy} variant="contained" onClick={mutate}>تأیید</Button></DialogActions></Dialog>
 <Dialog open={!!detail} onClose={() => setDetail(null)} fullWidth maxWidth="sm"><DialogTitle>{detail && archiveTitle(detail)}</DialogTitle><DialogContent><dl className="archive-details">{detail && [['نوع رکورد', detail.entity_type], ['شناسه', detail.id], ['موقعیت', detail.city], ['دلیل', detail.reason], ['بایگانی توسط', detail.archived_by], ['تاریخ بایگانی', archiveDate(detail)], ['یادداشت', detail.note || detail.internalNote || detail.description]].map(([k, v]) => <div key={String(k)}><dt>{k}</dt><dd>{v || 'ثبت نشده'}</dd></div>)}</dl></DialogContent><DialogActions><Button onClick={() => setDetail(null)}>بستن</Button></DialogActions></Dialog>
 <Dialog open={!!info} onClose={() => setInfo('')} fullWidth maxWidth="sm"><DialogTitle>{info}</DialogTitle><DialogContent>{info === 'بازیابی سریع' ? 'یک یا چند رکورد را انتخاب کرده و بازیابی را تأیید کنید. رکوردهای موفق از فهرست بایگانی حذف می‌شوند و خطاهای احتمالی جداگانه نمایش داده می‌شوند.' : 'حذف دائمی، سیاست نگهداری و پاکسازی زمان‌بندی‌شده در سرویس فعلی پشتیبانی نمی‌شوند. بازیابی اطلاعات از طریق سرویس موجود انجام می‌شود.'}</DialogContent><DialogActions><Button onClick={() => setInfo('')}>بستن</Button></DialogActions></Dialog>
 <Dialog open={creator} onClose={() => !busy && setCreator(false)} fullWidth maxWidth="xs"><DialogTitle>بایگانی رکورد</DialogTitle><DialogContent><div className="archive-create"><FileInput select label="نوع رکورد" value={recordType} onChange={e => setRecordType(e.target.value)}><MenuItem value="property">فایل یا درخواست ملکی</MenuItem><MenuItem value="activity">قرارداد یا پیگیری</MenuItem><MenuItem value="conversation">گفتگو</MenuItem></FileInput><FileInput label="شناسه رکورد" value={recordId} onChange={e => setRecordId(e.target.value)} inputProps={{ inputMode: 'numeric' }}/>{error && <Alert severity="error">{error}</Alert>}<Alert severity="info">شناسه رکورد موجود و قابل دسترسی را وارد کنید. بایگانی ممکن است انتشار فایل را به پیش‌نویس تغییر دهد.</Alert></div></DialogContent><DialogActions><Button disabled={busy} onClick={() => setCreator(false)}>انصراف</Button><Button variant="contained" disabled={busy || !recordId} onClick={addArchive}>بایگانی</Button></DialogActions></Dialog>
 </main>;
}
