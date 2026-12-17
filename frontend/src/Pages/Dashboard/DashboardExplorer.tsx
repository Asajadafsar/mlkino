import {DashboardPanel, useDashboardTheme} from './DashboardCards'
import {useViewPreference} from '../../Core/useViewPreference'
import {FilterPanel} from '../../Components/Filter/FilterPanel'
import {PanelPagination as Pagination} from '../../Components/Pagination/PanelPagination'
import {useEffect, useState} from 'react'
import {Alert, Button, Checkbox, Chip, Dialog, DialogContent, DialogTitle, FormControlLabel, LinearProgress} from '@mui/material'
import OpenInFull from '@mui/icons-material/OpenInFull'
import Close from '@mui/icons-material/Close'
import MapOutlined from '@mui/icons-material/MapOutlined'
import {Link} from 'react-router-dom'
import {DataProvider} from '../../Core/DataProvider'
import DashboardMap, {CityPoint} from './DashboardMap'
import DashboardResults, {layerLabels} from './DashboardResults'
import ReportFilters, {ReportFilterValues, ReportOption, reportFilterError} from './ReportFilters'
import {propertyResultHref, propertySortOptions} from './propertyBrowse'

type ExplorerData = {
    rows: CityPoint[]; points: CityPoint[]; matching_items: number; mapped_items: number
    page_size: number; offices: ReportOption[]; online_experts?: number
}

const propertyLayers = ['files', 'requests']
const precisionLabels: Record<string, string> = {
    record: 'مختصات ثبت‌شده', neighborhood: 'محدوده تقریبی محله', district: 'محدوده تقریبی منطقه', city: 'مرکز تقریبی شهر',
}

export default function DashboardExplorer({
    admin, manager, role, filters, onChange, compact = false, searchRequest, revision = 0, onOffices,
}: {
    compact?: boolean; admin: boolean; manager: boolean; role?: string | null
    onOffices?: (values: ReportOption[]) => void; searchRequest?: {layers: string[]}; revision?: number
    filters: ReportFilterValues; onChange: (values: ReportFilterValues) => void
}) {
    const themeStyle=useDashboardTheme()
    const [refreshRevision, setRefreshRevision] = useState(0)
    const [layers, setLayers] = useState<string[]>(role && !admin ? [...propertyLayers] : [])
    const [view, setView] = useViewPreference<string>('dashboard:explorer:'+(role || (admin?'admin':manager?'agency':'user')),compact?'list':'map',['map','list','cards'])
    const [presence, setPresence] = useState('all')
    const [page, setPage] = useState(1)
    const [data, setData] = useState<ExplorerData>()
    const [selected, setSelected] = useState<CityPoint>()
    const [full, setFull] = useState(false)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const [experts, setExperts] = useState<ReportOption[]>([])
    const publicBrowse = role === 'user' && !admin
    const options = [...propertyLayers, ...(!publicBrowse ? ['contracts'] : []),
        ...(manager ? ['agencies', 'experts'] : []), ...(admin ? ['users'] : [])]
    const layersKey = layers.join('|')
    const filterKey = JSON.stringify(filters)
    const key = JSON.stringify({...filters, browse: '1', detail: '1', paginate: '1', page: String(page), map_layers: layersKey, presence})
    const validation = reportFilterError(filters)

    useEffect(() => {
        setPage(1)
        setSelected(undefined)
    }, [filterKey, layersKey, presence])
    useEffect(() => {
        if (validation) {
            setError(validation)
            setBusy(false)
            return
        }
        let active = true
        setBusy(true)
        const timer = setTimeout(() => {
            DataProvider.get<ExplorerData>('dashboard/estate-overview/?' + new URLSearchParams(JSON.parse(key)))
                .then(response => {if (active) {setData(response.data);setError('')}})
                .catch(reason => {
                    if (active) {
                        setData(undefined)
                        setError(reason.response?.data?.message || 'دریافت نقشه و فهرست انجام نشد.')
                    }
                }).finally(() => {if (active) setBusy(false)})
        }, 250)
        return () => {active = false;clearTimeout(timer)}
    }, [key, revision, refreshRevision, validation])
    useEffect(() => {
        if (!admin) return
        let active = true
        DataProvider.get<{experts: ReportOption[]}>('dashboard/estate-overview/?report=1')
            .then(response => {if (active) setExperts(response.data.experts || [])}).catch(() => {})
        return () => {active = false}
    }, [admin, refreshRevision])
    useEffect(() => {
        if (!searchRequest) return
        setLayers(searchRequest.layers)
        setView('list',false)
        setFull(true)
    }, [searchRequest, setView])
    useEffect(() => {onOffices?.(data?.offices || [])}, [data, onOffices])

    const changeFilters = (values: ReportFilterValues) => {
        const {advanced, ...next} = values
        onChange(next)
    }
    const open = (point: CityPoint) => {
        setSelected(point)
        if (compact) setFull(true)
    }
    const details = (point: CityPoint) => {
        const href = propertyResultHref(point)
        const fields = [
            ['نوع', layerLabels[point.kind || '']], ['استان', point.province], ['شهر', point.city],
            ['منطقه', point.district], ['محله', point.neighborhood], ['دفتر', point.office],
            ['نوع ملک', point.propertyType], ['نوع معامله', point.contractType], ['متراژ', point.area],
            ['قیمت / رهن', point.totalPrice ?? point.mortgagePrice],
            ['دقت موقعیت', precisionLabels[point.precision || ''] || 'فاقد مختصات قابل نمایش'],
            ['عرض جغرافیایی', point.latitude], ['طول جغرافیایی', point.longitude],
        ]
        return <section className="dash-explorer-detail" aria-label="جزئیات مورد انتخاب‌شده">
            <h3>{point.title || point.city}</h3>
            <dl>{fields.map(([label, value]) => <div key={String(label)}>
                <dt>{label}</dt><dd>{Array.isArray(value) ? value.join('، ') : value ?? '—'}</dd>
            </div>)}</dl>
            {href && (point.public
                ? <Button component="a" href={href}>مشاهدهٔ جزئیات</Button>
                : <Button component={Link} to={href}>باز کردن پرونده</Button>)}
            <Button onClick={() => setSelected(undefined)}>بستن جزئیات</Button>
        </section>
    }
    const online = typeof data?.online_experts === 'number' && <Chip className="dash-explorer-online" color="success" variant="outlined"
        label={`کارشناسان آنلاین دفتر · ${data.online_experts.toLocaleString('fa-IR')}`}/>
    const content = () => <div className="dash-explorer-content">
        {online}
        <FilterPanel onRefresh={()=>setRefreshRevision(value=>value+1)} refreshing={busy} view={{value:view,onChange:setView,options:[{value:'map',label:'نمای نقشه'},{value:'list',label:'نمای لیستی'},{value:'cards',label:'نمای کارتی'}]}} onReset={()=>changeFilters({})}>
            <ReportFilters values={filters} onChange={changeFilters} offices={data?.offices} experts={experts} directory={admin}/>
        </FilterPanel>
        <div className="dash-explorer-toolbar">
            <select className="dash-explorer-sort" aria-label="مرتب‌سازی نقشه و فهرست" value={filters.sort || 'newest'}
                onChange={event => onChange({...filters, sort: event.target.value})}>
                {propertySortOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            {manager && <select aria-label="وضعیت حضور" value={presence} onChange={event => setPresence(event.target.value)}>
                <option value="all">همه وضعیت‌ها</option><option value="online">آنلاین</option><option value="offline">آفلاین</option>
            </select>}
            <Button startIcon={full ? <Close/> : <OpenInFull/>} onClick={() => setFull(!full)}>
                {full ? 'بستن نقشه تمام‌عرض' : 'باز کردن تمام‌عرض با جزئیات'}
            </Button>
        </div>
        <div className="dash-explorer-layers">{options.map(kind =>
            <FormControlLabel key={kind} label={layerLabels[kind]} control={<Checkbox size="small" checked={layers.includes(kind)}
                onChange={(_, checked) => setLayers(old => checked ? [...old, kind] : old.filter(value => value !== kind))}/>}/>
        )}</div>
        {busy && <LinearProgress/>}
        {error && <Alert severity="error">{error}</Alert>}
        {!layers.length && <Alert severity="info">حداقل یک دسته را انتخاب کنید.</Alert>}
        {data && <>
            <div className={'dash-explorer-body ' + (selected ? 'has-selection' : '')}>
                <div className="dash-explorer-display">
                    {view === 'map' ? <DashboardMap points={data.points || []} onSelect={open} matching={data.matching_items}
                        mapped={data.mapped_items} onExpand={() => setFull(true)}/>
                        : view === 'list' ? <DashboardResults rows={data.rows || []} total={data.matching_items} demo={false} onSelect={open}/>
                        : <div className="dash-explorer-cards">{data.rows?.map(point =>
                            <button key={point.kind + '-' + point.id} onClick={() => open(point)}>
                                <strong>{point.title || point.city}</strong><span>{layerLabels[point.kind || '']}</span>
                                <p>{[point.province, point.city, point.district, point.neighborhood].filter(Boolean).join(' / ')}</p>
                                <small>{point.office || 'بدون دفتر ثبت‌شده'}</small><b>مشاهده جزئیات</b>
                            </button>)}</div>}
                </div>
                {selected && details(selected)}
            </div>
            <Pagination disabled={busy} sx={{mt:2}} total={data.matching_items || 0} pageSize={data.page_size || 100}
                summary={<>{(data.matching_items || 0).toLocaleString('fa-IR')} مورد · {(data.mapped_items || 0).toLocaleString('fa-IR')} مورد دارای موقعیت قابل نمایش</>}
                page={page} count={Math.max(1, Math.ceil(data.matching_items / (data.page_size || 100)))}
                onChange={(_, value) => {setPage(value);setSelected(undefined)}}/>
        </>}
    </div>

    return <DashboardPanel component="section" className={'dash-explorer' + (compact ? ' is-compact' : '')}
        id="dashboard-map" label="نقشه و فهرست ملکینو" title={compact ? 'نقشه املاک' : 'نقشه، فهرست و پرونده‌های ملکینو'}
        description="موقعیت‌ها و پرونده‌های در دسترس شما" icon={<MapOutlined/>}
        action={compact && <Button size="small" onClick={() => setFull(true)}>فهرست و جزئیات</Button>}>
        {!full && (compact ? <>
            {online}
            {busy && <LinearProgress/>}
            {error && <Alert severity="error">{error}</Alert>}
            <DashboardMap points={data?.points || []} onSelect={open} matching={data?.matching_items || 0}
                mapped={data?.mapped_items || 0} onExpand={() => {setView('map',false);setFull(true)}}/>
        </> : content())}
        <Dialog fullScreen open={full} onClose={() => setFull(false)} aria-labelledby="dashboard-full-map" PaperProps={{className:"dash-dialog",style:themeStyle}}>
            <DialogTitle id="dashboard-full-map-title" className="dash-explorer-dialog-title">
                <span id="dashboard-full-map">نقشه و فهرست تمام‌عرض ملکینو</span><Button onClick={() => setFull(false)}>بستن</Button>
            </DialogTitle>
            <DialogContent className="dash-explorer-full">{full && content()}</DialogContent>
        </Dialog>
    </DashboardPanel>
}
