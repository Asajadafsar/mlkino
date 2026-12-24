import {CSSProperties, ReactNode, useId} from 'react'
import {Alert, Button, LinearProgress, Skeleton, useTheme} from '@mui/material'
import {alpha, lighten} from '@mui/material/styles'
import ArrowBackRounded from '@mui/icons-material/ArrowBackRounded'
import TrendingUpRounded from '@mui/icons-material/TrendingUpRounded'
import TrendingDownRounded from '@mui/icons-material/TrendingDownRounded'
import InboxOutlined from '@mui/icons-material/InboxOutlined'
import {Link} from 'react-router-dom'
import type {Count} from './DashboardInsights'

/** Shared tokens also travel with dialogs rendered outside the dashboard root. */
export function useDashboardTheme(): CSSProperties {
    const {palette} = useTheme()
    return {
        '--dash-ink': palette.text.primary,
        '--dash-muted': palette.text.secondary,
        '--dash-line': palette.divider,
        '--dash-paper': palette.background.paper,
        '--dash-soft': alpha(palette.primary.main, palette.mode === 'dark' ? .12 : .04),
        '--dash-primary': palette.mode === 'dark' ? lighten(palette.primary.main, .4) : palette.primary.main,
        '--dash-tint': alpha(palette.primary.main, .09),
        '--dash-secondary': palette.mode === 'dark' ? lighten(palette.secondary.main, .3) : palette.secondary.main,
        '--dash-amber': palette.mode === 'dark' ? palette.warning.light : palette.warning.dark,
        '--dash-teal': palette.mode === 'dark' ? palette.success.light : palette.success.main,
        '--dash-shadow': alpha(palette.primary.dark, palette.mode === 'dark' ? .12 : .055),
        '--dash-success': palette.mode === 'dark' ? palette.success.light : palette.success.main,
        '--dash-danger': palette.mode === 'dark' ? palette.error.light : palette.error.main,
    } as CSSProperties
}

export function DashboardEmpty({children, action}: {children: ReactNode; action?: ReactNode}) {
    return <div className="dash-empty-state"><InboxOutlined aria-hidden="true"/><p>{children}</p>{action}</div>
}

export function DashboardPanel({title, description, icon, action, children, className = '', loading = false, error, onRetry, id, label, component: Component = 'article'}: {
    title: string; description?: string; icon: ReactNode; action?: ReactNode; children: ReactNode;
    className?: string; loading?: boolean; error?: string; onRetry?: () => void;
    id?: string; label?: string; component?: 'article' | 'section';
}) {
    const titleId = useId()
    return <Component id={id} className={'dashboard-card dash-panel ' + className} aria-label={label} aria-labelledby={label ? undefined : titleId} aria-busy={loading}>
        <header className="dash-panel-header">
            <span className="dash-panel-icon">{icon}</span>
            <div className="dash-panel-heading"><h3 id={titleId}>{title}</h3>{description && <p>{description}</p>}</div>
            {action && <div className="dash-panel-action">{action}</div>}
        </header>
        {loading && <LinearProgress aria-label={'دریافت ' + title}/>}
        {error && <Alert severity="error" action={onRetry && <Button color="inherit" onClick={onRetry}>تلاش مجدد</Button>}>{error}</Alert>}
        <div className="dash-panel-body">{children}</div>
    </Component>
}

export function DashboardSection({title, description, number, action, children, className = ''}: {
    title: string; description: string; number: string; action?: ReactNode; children: ReactNode; className?: string;
}) {
    const id = useId()
    return <section className={'dash-workspace-section ' + className} aria-labelledby={id}>
        <header className="dash-section-header"><span className="dash-section-number" aria-hidden="true">{number}</span>
            <div><h2 id={id}>{title}</h2><p>{description}</p></div>
            {action && <div className="dash-section-action">{action}</div>}
        </header>
        {children}
    </section>
}

export const dashboardGrowth = (count?: Count) => count && count.previous > 0 ? Math.round((count.recent - count.previous) / count.previous * 100) : null

export function DashboardReportSummary({count, label}: {count?: Count; label: string}) {
    const growth = dashboardGrowth(count)
    return <div className="dash-report-headline"><div><strong>{count ? count.recent.toLocaleString('fa-IR') : '—'}</strong><span>{label}</span></div>
        {growth !== null && <span className={growth < 0 ? 'is-down' : 'is-up'}>{growth < 0 ? <TrendingDownRounded/> : <TrendingUpRounded/>}{Math.abs(growth).toLocaleString('fa-IR')}٪<small>نسبت به دوره قبل</small></span>}
    </div>
}

export function DashboardMetricCard({title, to, icon, tone = 'files', count, loading, unavailable}: {
    title: string; to: string; icon: ReactNode; tone?: string; count?: Count; loading?: boolean; unavailable?: boolean;
}) {
    const growth = dashboardGrowth(count)
    const maximum = Math.max(count?.recent || 0, count?.previous || 0, 1)
    return <Link className={'dashboard-stat-card tone-' + tone} to={to} aria-label={title} aria-busy={loading}>
        <div className="dash-stat-heading"><span className="dashboard-stat-icon">{icon}</span><span>{title}</span><ArrowBackRounded className="dash-stat-arrow"/></div>
        <div className="dashboard-stat-copy"><strong>{count ? count.total.toLocaleString('fa-IR') : loading ? <Skeleton width={52}/> : '—'}{count && <span className="dash-stat-total-label">کل</span>}</strong>
            {count && <span className="dash-stat-comparison" role="img" aria-label={`${count.recent.toLocaleString('fa-IR')} ثبت در ۳۰ روز اخیر، ${count.previous.toLocaleString('fa-IR')} ثبت در دوره قبل`}>
                <i style={{width:count.recent / maximum * 100 + '%'}}/><i style={{width:count.previous / maximum * 100 + '%'}}/>
            </span>}
        </div>
        <div className="dash-stat-foot">
            <small>{count ? count.recent.toLocaleString('fa-IR') + ' ثبت در ۳۰ روز' : unavailable ? 'دریافت نشد' : loading ? 'در حال دریافت' : 'آمار در دسترس نیست'}</small>
            {growth !== null && <span className={growth < 0 ? 'is-down' : 'is-up'} title="تغییر ثبت جدید نسبت به ۳۰ روز قبل">{growth < 0 ? <TrendingDownRounded/> : <TrendingUpRounded/>}{Math.abs(growth).toLocaleString('fa-IR')}٪</span>}
        </div>
    </Link>
}

export type DashboardColumn<T> = {key: string; title: string; render: (row: T, index: number) => ReactNode}
export function DashboardTableCard<T extends {id: number}>({title, icon, to, rows, columns, loading, error, onRetry}: {
    title: string; icon: ReactNode; to: string; rows: T[]; columns: DashboardColumn<T>[];
    loading?: boolean; error?: string; onRetry?: () => void;
}) {
    return <DashboardPanel title={title} description="پنج مورد اخیر" icon={icon} loading={loading} error={error} onRetry={onRetry}
        className="dash-recent-card" action={<Button component={Link} to={to} size="small" endIcon={<ArrowBackRounded/>}>مشاهده همه</Button>}>
        {rows.length ? <div className="dashboard-table-scroll" role="region" aria-label={'جدول ' + title} tabIndex={0}>
            <table><thead><tr>{columns.map(column => <th key={column.key} scope="col">{column.title}</th>)}</tr></thead>
                <tbody>{rows.slice(0, 5).map((row, index) => <tr key={row.id}>{columns.map(column => <td key={column.key}>{column.render(row, index)}</td>)}</tr>)}</tbody>
            </table>
        </div> : !error && !loading && <DashboardEmpty>هنوز موردی ثبت نشده است.</DashboardEmpty>}
        {loading && !rows.length && <div className="dash-table-skeleton"><Skeleton/><Skeleton/><Skeleton/></div>}
    </DashboardPanel>
}
