import {HeroActions} from '../../../Components/Workspace/HeroActions'
import {ListEmptyState} from '../../../Components/EmptyState/ListEmptyState'
import {useViewPreference} from '../../../Core/useViewPreference'
import {FilterPanel} from '../../../Components/Filter/FilterPanel'
import {useContext, useEffect, useState} from 'react'
import {Link} from 'react-router-dom'
import {Alert, Avatar, Button, Dialog, DialogContent, DialogTitle, LinearProgress, MenuItem} from '@mui/material'
import {Add, Search, CalendarMonthOutlined, AccessTime, Sync, CheckCircleOutline, LayersOutlined, NotificationsNone, TaskAlt, MoreHoriz, Close} from '@mui/icons-material'
import {CurrentUserContext} from '../../../Core/CurrentUser'
import {DataProvider} from '../../../Core/DataProvider'
import {TaskComposer, localTaskDay} from '../TaskComposer'
import {DeleteTaskButton} from '../DeleteTaskButton'
import {formatDateOnly} from '../../../Core/FormatDate'
import {taskStatusOptions} from '../Tasks'
import FileInput from '../../Files/FileInput'
import DatePickerFilter from '../../../Components/Filter/DatePicker'
import {BoardTask, filterBoard, weekStart} from './taskBoardData'
import '../../Files/filesWorkspace.css'
import './taskBoard.css'
const states = [{ key: 'pending', title: 'در انتظار', icon: <AccessTime /> }, { key: 'in_progress', title: 'در حال انجام', icon: <Sync /> }, { key: 'done', title: 'انجام‌شده', icon: <CheckCircleOutline /> }];
const initial = { search: '', period: 'all', date: '', assignee: '', priority: '', status: '', tag: '' };
const fa = (n: number) => n.toLocaleString('fa-IR');
const displayDate = formatDateOnly;
export function TasksList() {
    const { user } = useContext(CurrentUserContext), manager = ['superadmin', 'agency'].includes(user.role), today = localTaskDay();
    const [rows, setRows] = useState<BoardTask[]>([]), [reminders, setReminders] = useState<any[]>([]), [loading, setLoading] = useState(true), [error, setError] = useState(''), [reminderError, setReminderError] = useState(''), [attempt, setAttempt] = useState(0), [filters, setFilters] = useState(initial), [view, setView] = useViewPreference<string>('tasks', 'board', ['board', 'cards']), [open, setOpen] = useState(false), [detail, setDetail] = useState<BoardTask | null>(null), [busy, setBusy] = useState<number | null>(null), [notice, setNotice] = useState('');
    useEffect(() => { let active = true; setLoading(true); setError(''); setRows([]); async function load() { try {
        let all: BoardTask[] = [], page = 1;
        while (active) {
            const r = await DataProvider.get<any>(`tasks/?period=all&page=${page}&page_size=100`);
            all.push(...r.data.results);
            if (!r.data.results.length || all.length >= r.data.total_results)
                break;
            page++;
        }
        if (active)
            setRows(all);
    }
    catch (e: any) {
        if (active)
            setError(e.message || 'دریافت وظایف ناموفق بود.');
    }
    finally {
        if (active)
            setLoading(false);
    } } void load(); return () => { active = false; }; }, [attempt, today]);
    useEffect(() => { let active = true; setReminderError(''); DataProvider.get<any>('reminders/?is_done=false&page_size=100').then(r => { if (active)
        setReminders(r.data.results || []); }).catch(() => { if (active)
        setReminderError('دریافت یادآوری‌ها ناموفق بود.'); }); return () => { active = false; }; }, [attempt]);
    const change = (field: string, value: string) => setFilters(f => ({ ...f, [field]: value }));
    const filtered = filterBoard(rows, filters, today), todayRows = rows.filter(t => t.due_date === today), start = weekStart(today), end = new Date(start + 'T12:00:00Z');
    end.setUTCDate(end.getUTCDate() + 7);
    const weekRows = rows.filter(t => t.due_date >= start && t.due_date < end.toISOString().slice(0, 10)), completed = weekRows.filter(t => t.status === 'done').length, percentage = weekRows.length ? Math.round(completed / weekRows.length * 100) : 0;
    const assignees = Array.from(new Map(rows.flatMap(t => t.assignments || []).map(a => [a.assignee, a.full_name])).entries());
    const changeStatus = async (task: BoardTask, status: BoardTask['status']) => { if (busy !== null)
        return; setBusy(task.id); setError(''); try {
        await DataProvider.patch(`dashboard/tasks/${task.id}/toggle/`, { data: { status } });
        setAttempt(v => v + 1);
        setDetail(null);
    }
    catch (e: any) {
        setError(e.message || 'تغییر وضعیت ناموفق بود.');
    }
    finally {
        setBusy(null);
    } };
    const stats = [{ title: 'همه وظایف', value: rows.length, icon: <LayersOutlined />, tone: 'blue' }, { title: 'در انتظار', value: rows.filter(t => t.status === 'pending').length, icon: <AccessTime />, tone: 'amber' }, { title: 'در حال انجام', value: rows.filter(t => t.status === 'in_progress').length, icon: <Sync />, tone: 'purple' }, { title: 'انجام‌شده', value: rows.filter(t => t.status === 'done').length, icon: <CheckCircleOutline />, tone: 'green' }, { title: 'امروز', value: todayRows.length, icon: <CalendarMonthOutlined />, tone: 'blue' }, { title: 'این هفته', value: weekRows.length, icon: <CalendarMonthOutlined />, tone: 'purple' }];
    const card = (task: BoardTask) => { const done = task.assignments.filter(a => a.status === 'done').length, total = task.assignments.length, progress = total ? Math.round(done / total * 100) : 0; return <article className={'task-board-card state-' + task.status} key={task.id}><div className="task-card-top"><Avatar sx={{ width: 30, height: 30, fontSize: 12 }}>{task.assignments[0]?.full_name?.slice(0, 1) || '؟'}</Avatar><button className="task-title" onClick={() => setDetail(task)}>{task.title}</button>{task.status === 'done' ? <CheckCircleOutline color="success"/> : task.priority && <em className={'priority-' + task.priority}>{task.priority}</em>}</div><p>{task.description || 'توضیحی ثبت نشده است.'}</p><div className="task-tags">{task.tags?.map(tag => <span key={tag}>{tag}</span>)}</div><div className="task-card-footer"><span><CalendarMonthOutlined />{displayDate(task.due_date)}</span><div className="task-progress" role="progressbar" aria-label={'پیشرفت ' + task.title} aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><i style={{ width: progress + '%' }}/></div><small>{fa(done)}/{fa(total)}</small><button onClick={() => setDetail(task)} aria-label={'جزئیات ' + task.title}><MoreHoriz /></button></div></article>; };
    return <main className="task-workspace" dir="rtl"><header className="task-hero" style={{ '--task-image': "url('/assets/estate-hero-v1.webp')" } as React.CSSProperties}><img src="/assets/tasks-3d.webp" alt=""/><div><h1>کارهای مهم و برنامه روزانه</h1><p>مدیریت، پیگیری و برنامه‌ریزی کارهای روزانه تیم ملکینو</p></div>{manager && <HeroActions><Button variant="contained" startIcon={<Add />} onClick={() => setOpen(true)}>وظیفه جدید</Button></HeroActions>}</header>
 {notice && <Alert severity="success" onClose={() => setNotice('')}>{notice}</Alert>}{error && <Alert severity="error" action={<Button onClick={() => setAttempt(v => v + 1)}>تلاش مجدد</Button>}>{error}</Alert>}{loading && <LinearProgress aria-label="دریافت وظایف"/>}
 <div className="task-summary-row"><div className="task-today-label"><CalendarMonthOutlined /><div><strong>برنامه امروز</strong><small>{new Date(today + 'T12:00:00').toLocaleDateString('fa-IR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</small></div></div><div className="task-stats">{stats.map(s => <div className={'task-stat tone-' + s.tone} key={s.title}><span>{s.icon}</span><div><small>{s.title}</small><strong>{loading ? '—' : fa(s.value)}</strong></div></div>)}</div></div>
 <div className="task-layout"><aside className="task-sidebar"><section className="task-side-panel"><h2><CalendarMonthOutlined />برنامه امروز</h2><div className="task-agenda">{todayRows.slice(0, 5).map(t => <button key={t.id} onClick={() => setDetail(t)}><span><CalendarMonthOutlined /></span><div><strong>{t.title}</strong><small>{t.description}</small></div>{t.time && <time>{t.time}</time>}</button>)}{!todayRows.length && <ListEmptyState title="برنامه‌ای برای امروز ثبت نشده است." compact/>}</div></section><section className="task-side-panel"><h2><NotificationsNone />یادآوری‌ها و رویدادهای پیش‌رو</h2>{reminderError ? <Alert severity="warning">{reminderError}</Alert> : reminders.filter(r => r.remind_at?.slice(0, 10) >= today).sort((a, b) => a.remind_at.localeCompare(b.remind_at)).slice(0, 3).map(r => <Link to="/reminders" key={r.id} className="task-reminder"><CalendarMonthOutlined /><span>{r.title || r.description || r.text || 'یادآوری'}</span><small>{displayDate(r.remind_at.slice(0, 10))}</small></Link>)}{!reminders.length && !reminderError && <ListEmptyState title="یادآوری پیش‌رویی ثبت نشده است." compact/>}</section><section className="task-side-panel"><h2><TaskAlt />خلاصه انجام کارها</h2><div className="task-week-summary"><ul>{[{ title: 'کل وظایف هفته', n: weekRows.length }, { title: 'انجام‌شده', n: completed }, { title: 'در حال انجام', n: weekRows.filter(t => t.status === 'in_progress').length }, { title: 'در انتظار', n: weekRows.filter(t => t.status === 'pending').length }].map(s => <li key={s.title}><span>{s.title}</span><b>{fa(s.n)}</b></li>)}</ul><div className="task-ring" style={{ background: `conic-gradient(#2bbd70 ${percentage}%,#e0e5f3 0)` }}><strong>{fa(percentage)}٪</strong></div></div></section></aside>
 <div className="task-main"><FilterPanel onRefresh={() => setAttempt(value => value + 1)} refreshing={loading} view={{ value: view, onChange: setView, options: [{ value: 'board', label: 'نمای برد' }, { value: 'cards', label: 'نمای کارتی' }] }} onReset={() => setFilters(initial)}><section className="task-toolbar"><FileInput label="جستجو در وظایف" placeholder="جستجو در وظایف..." value={filters.search} onChange={e => change('search', e.target.value)} InputProps={{ startAdornment: <Search fontSize="small"/> }}/><FileInput select label="بازه زمانی" value={filters.period} onChange={e => { change('period', e.target.value); change('date', ''); }}>{[['all', 'همه تاریخ‌ها'], ['today', 'امروز'], ['week', 'این هفته'], ['overdue', 'سررسید گذشته'], ['upcoming', 'آینده']].map(([key, text]) => <MenuItem key={key} value={key}>{text}</MenuItem>)}</FileInput><FileInput select label="مسئول" value={filters.assignee} onChange={e => change('assignee', e.target.value)}><MenuItem value="">همه افراد</MenuItem>{assignees.map(([id, name]) => <MenuItem key={id} value={String(id)}>{name}</MenuItem>)}</FileInput><FileInput select label="وضعیت" value={filters.status} onChange={e => change('status', e.target.value)}><MenuItem value="">همه وضعیت‌ها</MenuItem>{taskStatusOptions.map(s => <MenuItem key={s.value} value={s.value}>{s.label}</MenuItem>)}</FileInput><details className="task-date-filter"><summary>تاریخ مشخص</summary><DatePickerFilter mode="controlled" item={{ label: 'تاریخ وظیفه' }} value={filters.date || null} onChange={v => { change('period', 'all'); change('date', v || ''); }}/></details></section></FilterPanel>
 {view === 'board' ? <div className="task-board">{states.map(s => <section className={'task-column state-' + s.key} key={s.key}><header>{s.icon}<h2>{s.title}</h2><b>{fa(filtered.filter(t => t.status === s.key).length)}</b></header><div>{filtered.filter(t => t.status === s.key).map(card)}</div>{!filtered.some(t => t.status === s.key) && <ListEmptyState title="وظیفه‌ای در این ستون نیست." compact/>}<Button onClick={() => change('status', filters.status === s.key ? '' : s.key)}>مشاهده همه {s.title} ({fa(filtered.filter(t => t.status === s.key).length)})</Button></section>)}</div> : <div className="task-card-grid">{filtered.map(card)}</div>}{!filtered.length && !loading && <ListEmptyState title="وظیفه‌ای مطابق فیلترها پیدا نشد." action={<Button variant="outlined" onClick={() => setFilters(initial)}>نمایش همه کارها</Button>}/>}</div></div>
 <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="sm"><DialogTitle>ثبت وظیفه جدید</DialogTitle><DialogContent>{<TaskComposer onSaved={() => { setOpen(false); setFilters(initial); setAttempt(v => v + 1); setNotice('وظیفه ثبت شد و در فهرست همه کارها قرار گرفت.'); }}/>}</DialogContent></Dialog>
 <Dialog open={!!detail} onClose={() => setDetail(null)} fullWidth maxWidth="sm"><DialogTitle>{detail?.title}</DialogTitle><DialogContent>{detail && <div className="task-detail"><p>{detail.description}</p><p>سررسید: {displayDate(detail.due_date)}</p><p>مسئولان: {detail.assignments.map(a => a.full_name).join('، ') || 'تعیین نشده'}</p><FileInput select label="تغییر وضعیت" value={detail.status} disabled={(!manager) || busy !== null} onChange={e => changeStatus(detail, e.target.value as BoardTask['status'])}>{taskStatusOptions.map(s => <MenuItem key={s.value} value={s.value}>{s.label}</MenuItem>)}</FileInput>{error && <Alert severity="error">{error}</Alert>}{<Button component={Link} to={'/tasks/' + detail.id}>جزئیات و ویرایش</Button>}<DeleteTaskButton task={detail} disabled={busy !== null} onDeleted={() => {setRows(previous => previous.filter(row => row.id !== detail.id));setDetail(null);setNotice('وظیفه حذف شد.');}}/><Button onClick={() => setDetail(null)} startIcon={<Close />}>بستن</Button></div>}</DialogContent></Dialog>
 </main>;
}
