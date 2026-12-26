import {HeroActions} from '../../Components/Workspace/HeroActions'
import {canAccessUserRoute, canCreatePropertyFile} from '../../Core/AccessControl'
import {usePanelSettings} from '../../Core/PanelSettingsContext'
import {ListEmptyState} from '../../Components/EmptyState/ListEmptyState'
import {visibleOperationFilters} from './reportPresentation'
import {FilterPanel} from '../../Components/Filter/FilterPanel'
import {ReactNode, useContext, useEffect, useState} from 'react'
import {Link} from 'react-router-dom'
import {Alert, Button, Dialog, DialogContent, DialogTitle, LinearProgress, MenuItem} from '@mui/material'
import {PeopleOutline, EventAvailableOutlined, FavoriteBorder, LayersOutlined, DescriptionOutlined, AccountBalanceWalletOutlined, AccountTreeOutlined, ArchiveOutlined, FlashOnOutlined, GridViewOutlined, Add, ArrowBack, WarningAmber, Timeline, BarChartOutlined, Close, AltRouteOutlined, SettingsOutlined} from '@mui/icons-material'
import {BarChart} from '@mui/x-charts/BarChart'
import {PieChart} from '@mui/x-charts/PieChart'
import {CurrentUserContext} from '../../Core/CurrentUser'
import api from '../../Core/Request'
import FileInput from '../Files/FileInput'
import {persianNumber, unpack, workflowError, dateTime} from './workflowClient'
import {recentOperations} from './operationData'
import '../Files/filesWorkspace.css'
import './operations.css'
const colors = ['#2971ff', '#b6a3ff', '#ffab3a', '#90d8ff'];
function Panel({ title, subtitle, icon, children, footer, to, className = '' }: {
    title: string;
    subtitle: string;
    icon: ReactNode;
    children: ReactNode;
    footer?: string;
    to?: string;
    className?: string;
}) { return <section className={'op-panel ' + className}><div className="op-heading"><span>{icon}</span><div><h2>{title}</h2><p>{subtitle}</p></div></div><div className="op-panel-body">{children}</div>{to && <Button component={Link} to={to} className="op-footer">{footer}<ArrowBack fontSize="small"/></Button>}</section>; }
export function WorkflowOverview() {
    const { user } = useContext(CurrentUserContext), admin = user.role === 'superadmin', professional = ['superadmin', 'agency', 'expert'].includes(user.role), manager = ['superadmin', 'agency'].includes(user.role), finance = manager || user.permissions?.can_finance === true;
    const {settings} = usePanelSettings();
    const referralsEnabled = settings.features.assignments !== false;
    const [data, setData] = useState<Record<string, any>>({}), [loading, setLoading] = useState(true), [errors, setErrors] = useState<string[]>([]), [attempt, setAttempt] = useState(0), [period, setPeriod] = useState('month'), [quick, setQuick] = useState(false);
    useEffect(() => {
        let active = true;
        setData({});
        setErrors([]);
        setLoading(true);
        const sources: Record<string, string> = { overview: 'workflows/', tasks: 'tasks/?period=today&page_size=4', visits: 'workflows/visits/?page_size=5' };
        if (referralsEnabled) sources.assignments = 'workflows/assignments/?page_size=5';
        if (finance)
            sources.finance = 'workflows/finance/?page_size=5';
        if (manager)
            sources.report = 'workflows/reports/?report=operations&group_by=type&page_size=1&period=' + period + '&filters=' + encodeURIComponent(visibleOperationFilters());
        Promise.allSettled(Object.entries(sources).map(async ([key, path]) => ({ key, result: unpack(await api.get(path)) }))).then(results => { if (!active)
            return; const next: Record<string, any> = {}, failures: string[] = []; results.forEach((r, i) => { if (r.status === 'fulfilled')
            next[r.value.key] = r.value.result;
        else
            failures.push(Object.keys(sources)[i] + ': ' + workflowError(r.reason)); }); setData(next); setErrors(failures); setLoading(false); });
        return () => { active = false; };
    }, [attempt, period, finance, manager, referralsEnabled]);
    const modules = [{title: 'سیستم ارجاع', text: data.overview?.counts?.pending_assignments != null ? `${persianNumber(data.overview.counts.pending_assignments)} ارجاع در انتظار بررسی` : 'پیگیری وضعیت و مسئول رسیدگی به پرونده‌ها', to: '/assignments', icon: <AltRouteOutlined/>, show: referralsEnabled}, {title: 'تنظیمات ارجاع', text: 'تعیین روش توزیع، دفتر مقصد و مهلت پاسخ', to: '/routing-settings', icon: <SettingsOutlined/>, show: admin && settings.features['routing-settings'] !== false}, { title: 'مدیریت مشتریان', text: 'مشاهده، ثبت و مدیریت اطلاعات مشتریان', to: '/crm', icon: <PeopleOutline />, show: professional }, { title: 'بازدیدهای ملک', text: 'برنامه‌ریزی و ثبت بازدیدهای ملکی', to: '/visits', icon: <EventAvailableOutlined />, show: true }, { title: 'پیشنهادهای ملکی', text: 'مدیریت پیشنهادها و ارائه گزینه‌های مناسب', to: '/offers', icon: <LayersOutlined />, tone: 'purple', show: professional }, { title: 'علاقه‌مندی‌های من', text: 'لیست املاک مورد علاقه و پیگیری تغییرات', to: '/favorites', icon: <FavoriteBorder />, tone: 'purple', show: true }, { title: 'اسناد و حسابداری', text: 'مدیریت اسناد مالی، فاکتورها و پرداخت‌ها', to: '/finance', icon: <DescriptionOutlined />, show: finance }, { title: 'تنظیمات مالی', text: 'تعریف تعرفه‌ها، مالیات و سیاست‌های مالی', to: '/financial-settings', icon: <AccountBalanceWalletOutlined />, tone: 'amber', show: manager }, { title: 'بایگانی و بازیابی', text: 'آرشیو، جستجو و بازیابی اطلاعات و اسناد', to: '/archives', icon: <ArchiveOutlined />, tone: 'purple', show: professional }].filter(x => x.show);
    const activities = recentOperations(data);
    const urgent = data.tasks?.stats?.pending;
    const stats = [['اشخاص CRM', data.overview?.counts?.contacts, <PeopleOutline />, 'blue'], ['بازدیدها', data.overview?.counts?.visits, <EventAvailableOutlined />, 'green'], ['اسناد مالی', finance ? data.overview?.counts?.finance : undefined, <DescriptionOutlined />, 'blue'], ['وظایف در انتظار امروز', urgent, <WarningAmber />, 'red']];
    const distribution = (data.report?.comparison || []).filter((r: any) => r.current > 0), total = distribution.reduce((n: number, r: any) => n + r.current, 0), trend = data.report?.trend || [];
    return <main className="operations-workspace" dir="rtl"><header className="op-hero" style={{ '--op-image': "url('/assets/estate-hero-v1.webp')" } as React.CSSProperties}><div className="op-hero-title"><span><DescriptionOutlined /></span><div><h1>مرکز عملیات ملکینو</h1><p>دسترسی به گردش‌کارهای عملیاتی، بازدیدها و اسناد مالی در یک مرکز یکپارچه</p></div></div><HeroActions className="op-hero-actions"><Button variant="contained" startIcon={<Add />} onClick={() => setQuick(true)}>ایجاد عملیات جدید</Button><Button variant="outlined" startIcon={<FlashOnOutlined />} onClick={() => document.getElementById('op-modules')?.scrollIntoView({ behavior: 'smooth' })}>ورود سریع</Button>{admin && <Button variant="outlined" component={Link} to="/workspace-roles" startIcon={<PeopleOutline />}>مدیریت دسترسی</Button>}</HeroActions></header>

 {loading && <LinearProgress aria-label="دریافت مرکز عملیات"/>}{errors.length > 0 && <Alert severity="warning" action={<Button onClick={() => setAttempt(x => x + 1)}>تلاش مجدد</Button>}>بخشی از اطلاعات دریافت نشد. {errors.join('؛ ')}</Alert>}
 <div className="op-stats">{stats.map(([title, value, icon, tone]) => <article className={'op-stat tone-' + tone} key={String(title)}><span>{icon}</span><div><h3>{title}</h3><strong>{loading ? '—' : persianNumber(value)}</strong><small>{title === 'وظایف در انتظار امروز' ? 'نیازمند بررسی و پیگیری' : 'در محدوده دسترسی شما'}</small></div></article>)}</div>
 <section className="op-panel op-modules" id="op-modules"><div className="op-heading"><span><GridViewOutlined /></span><div><h2>عملیات و ماژول‌های کلیدی</h2><p>دسترسی سریع به مهم‌ترین عملیات‌های روزانه و مدیریت فرآیندهای سازمان</p></div></div><div className="op-module-grid">{modules.map(m => <Link key={m.to} to={m.to} className={'op-module tone-' + (m.tone || 'blue')}><span>{m.icon}</span><div><h3>{m.title}</h3><p>{m.text}</p></div><i><ArrowBack /></i></Link>)}</div></section>
 <div className="op-content"><Panel className="op-activities" title="فعالیت‌های اخیر" subtitle="آخرین رویدادهای قابل دسترسی شما" icon={<Timeline />} footer={admin ? 'مشاهده همه فعالیت‌ها' : undefined} to={admin ? '/logs' : undefined}>{activities.length ? activities.map((r: any, i: number) => <Link className="op-activity" to={r.to} key={r.id}><span className="op-row-icon">{i % 2 ? <AccountTreeOutlined /> : <EventAvailableOutlined />}</span><div><strong>{r.title}</strong><small>{r.detail}</small></div><time>{r.at ? new Date(r.at).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tehran' }) : '—'}</time></Link>) : <ListEmptyState compact title={<> فعالیتی برای نمایش وجود ندارد. </>}/>}</Panel>

 <Panel title="عملیات امروز" subtitle="مهم‌ترین برنامه‌ها و وظایف عملیاتی امروز" icon={<EventAvailableOutlined />} footer="مشاهده تقویم عملیاتی" to="/tasks">{data.tasks?.results?.length ? data.tasks.results.slice(0, 4).map((r: any, i: number) => <div className="op-list-row" key={r.id}>{<span className="op-row-icon"><EventAvailableOutlined /></span>}<Link to={'/tasks/' + r.id}><strong>{r.title}</strong><small>{r.description || 'مشاهده جزئیات وظیفه'}</small></Link></div>) : <ListEmptyState compact title={<> وظیفه‌ای برای امروز ثبت نشده است. </>}/>}</Panel>
 <section className="op-panel op-analytics"><div className="op-analytics-heading"><div className="op-heading"><span><BarChartOutlined /></span><div><h2>تحلیل عملیاتی</h2><p>مرور عملکرد عملیات و روندهای کلیدی</p></div></div><FilterPanel onRefresh={() => setAttempt(value => value + 1)} refreshing={loading} onReset={() => setPeriod('month')}><FileInput select label="بازه تحلیل" value={period} onChange={e => setPeriod(e.target.value)}><MenuItem value="week">هفته جاری</MenuItem><MenuItem value="month">ماه جاری</MenuItem><MenuItem value="year">سال جاری</MenuItem></FileInput></FilterPanel></div>{trend.length && total ? <div className="op-chart-layout"><div className="op-distribution"><ul>{distribution.map((r: any, i: number) => <li key={r.label}><i style={{ background: colors[i % 4] }}/>{r.label}<b>{persianNumber(Math.round(r.current / total * 100))}٪</b></li>)}</ul><div className="op-donut"><PieChart height={185} margin={{ left: 5, right: 5, top: 5, bottom: 5 }} series={[{ innerRadius: 60, outerRadius: 85, data: distribution.map((r: any, i: number) => ({ id: r.label, label: r.label, value: r.current, color: colors[i % 4] })) }]} slotProps={{ legend: { hidden: true } }}/><span><strong>{persianNumber(total)}</strong><small>عملیات کل</small></span></div></div><div className="op-trend"><BarChart height={215} xAxis={[{ scaleType: 'band', data: trend.map((r: any) => dateTime(r.date).split('،')[0]), tickLabelStyle: { fontSize: 10 } }]} series={[{ data: trend.map((r: any) => r.count), label: 'عملیات ثبت‌شده', color: '#6499ff' }]} margin={{ left: 35, right: 10, top: 25, bottom: 40 }} slotProps={{ legend: { hidden: true } }} borderRadius={5}/></div></div> : <ListEmptyState compact title={<> {manager ? 'در این بازه داده‌ای برای تحلیل موجود نیست.' : 'تحلیل تجمیعی برای مدیران دفتر در دسترس است.'} </>}/>}</section></div>
 <Dialog open={quick} onClose={() => setQuick(false)} fullWidth maxWidth="sm"><DialogTitle>ایجاد عملیات جدید<Button onClick={() => setQuick(false)} aria-label="بستن"><Close /></Button></DialogTitle><DialogContent><div className="op-quick-links">{[{ to: '/requests/create', title: 'ثبت درخواست ملک' }, ...(professional && canCreatePropertyFile(user.role, user.permissions, settings.features) ? [{ to: '/files/create', title: 'ثبت فایل ملکی' }] : []), ...(manager ? [{ to: '/tasks/create', title: 'ایجاد وظیفه جدید' }] : []), { to: '/visits', title: 'رزرو بازدید' }, ...(finance ? [{ to: '/finance', title: 'ثبت سند مالی' }] : [])].filter(action => canAccessUserRoute(user.role, action.to, user.permissions) && (action.to !== '/requests/create' || settings.features.requests !== false)).map(r => <Button key={r.to} component={Link} to={r.to} variant="outlined">{r.title}</Button>)}</div></DialogContent></Dialog>
 </main>;
}
