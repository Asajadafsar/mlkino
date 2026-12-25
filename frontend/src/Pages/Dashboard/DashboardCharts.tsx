import {useRef, useState, type PointerEvent} from 'react'
import {Button, IconButton, MenuItem, TextField, Tooltip, useTheme} from '@mui/material'
import ChevronLeftRounded from '@mui/icons-material/ChevronLeftRounded'
import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded'
import {LineChart} from '@mui/x-charts/LineChart'
import {BarChart} from '@mui/x-charts/BarChart'
import {PieChart} from '@mui/x-charts/PieChart'
import {DashboardEmpty} from './DashboardCards'
import type {FilteredReport} from './DashboardReporting'

type Category = {id: string; label: string}
type ChartSeries = {id: string; label: string; values: number[]}
type KeyItem = {id: string; label: string; color: string}
const number = (value: number | null) => (value ?? 0).toLocaleString('fa-IR')
const dateLabel = (date: string) => new Date(date + 'T12:00:00').toLocaleDateString('fa-IR', {month: 'short', day: 'numeric'})
const shortLabel = (label: string) => label.length > 16 ? label.slice(0, 15) + '…' : label
const lineMargin = {left: 42, right: 16, top: 16, bottom: 32}
const barMargin = {...lineMargin, bottom: 42}
function useChartColors() {
    const {palette} = useTheme()
    return [palette.primary.main, palette.success.main, palette.secondary.main, palette.warning.main, palette.error.main, palette.info.main]
}
function ChartKey({items, hidden, onToggle}: {items: KeyItem[]; hidden: string[]; onToggle: (id: string) => void}) {
    return <div className="dash-chart-key" role="group" aria-label="سری‌های نمودار">{items.map(item =>
        <button key={item.id} type="button" aria-pressed={!hidden.includes(item.id)} onClick={() => onToggle(item.id)}>
            <i style={{background: item.color}}/>{item.label}
        </button>)}</div>
}
function ChartInspector({options, index, onChange, values, date = false}: {
    options: Category[]; index: number; onChange: (index: number) => void;
    values: (KeyItem & {value: number})[]; date?: boolean;
}) {
    return <div className="dash-chart-inspector">
        <div className="dash-chart-navigation">
            <Tooltip title="نقطه قبلی"><span><IconButton size="small" aria-label="نقطه قبلی" disabled={index <= 0} onClick={() => onChange(index - 1)}><ChevronRightRounded/></IconButton></span></Tooltip>
            <TextField select size="small" variant="outlined" className="dash-chart-selector"
                label={date ? 'روز نمودار' : 'گروه نمودار'} value={options[index]?.id || ''}
                onChange={event => onChange(options.findIndex(option => option.id === event.target.value))}
                InputLabelProps={{shrink: true}}
                SelectProps={{SelectDisplayProps: {'aria-label': date ? 'روز نمودار' : 'گروه نمودار'},
                    MenuProps: {PaperProps: {className: 'dash-chart-select-menu', dir: 'rtl', sx: {maxHeight: 280, maxWidth: 'calc(100vw - 32px)'}}}}}>
                {options.map(option => <MenuItem key={option.id} value={option.id}>{option.label}</MenuItem>)}
            </TextField>
            <Tooltip title="نقطه بعدی"><span><IconButton size="small" aria-label="نقطه بعدی" disabled={index >= options.length - 1} onClick={() => onChange(index + 1)}><ChevronLeftRounded/></IconButton></span></Tooltip>
        </div>
        <dl aria-live="polite" aria-label="مقادیر نقطه انتخاب‌شده">{values.map(value => <div key={value.id}>
            <dt><i style={{background: value.color}}/>{value.label}</dt><dd>{number(value.value)}</dd>
        </div>)}</dl>
    </div>
}
function NoVisibleSeries({onReset}: {onReset: () => void}) {
    return <DashboardEmpty action={<Button onClick={onReset}>نمایش همه سری‌ها</Button>}>یک سری را برای نمایش انتخاب کنید.</DashboardEmpty>
}

/** Axis hover state is not available before a mobile tap's synthesized click. */
function usePlotTouch(count: number, select: (index: number) => void, band = false) {
    const start = useRef<{x: number; y: number; id: number} | null>(null)
    const lastTap = useRef<number | null>(null)
    const margin = band ? barMargin : lineMargin
    const cancel = () => {start.current = null}
    return {
        acceptClick: () => lastTap.current === null || Date.now() - lastTap.current > 500,
        handlers: {
            onPointerDown(event: PointerEvent<HTMLDivElement>) {
                if (event.isPrimary === false) {cancel(); return}
                if (event.pointerType === 'touch' || event.pointerType === 'pen') start.current = {x: event.clientX, y: event.clientY, id: event.pointerId}
            },
            onPointerMove(event: PointerEvent<HTMLDivElement>) {
                if (start.current && (Math.abs(event.clientX - start.current.x) > 10 || Math.abs(event.clientY - start.current.y) > 10)) cancel()
            },
            onPointerCancel: cancel,
            onPointerUp(event: PointerEvent<HTMLDivElement>) {
                const first = start.current
                cancel()
                if (!first || first.id !== event.pointerId || !count || Math.abs(event.clientX - first.x) > 10 || Math.abs(event.clientY - first.y) > 10) return
                const box = event.currentTarget.getBoundingClientRect()
                const x = event.clientX - box.left - margin.left
                const width = box.width - margin.left - margin.right
                const y = event.clientY - box.top
                if (width <= 0 || x < 0 || x > width || y < margin.top || y > box.height - margin.bottom) return
                lastTap.current = Date.now()
                select(Math.min(count - 1, band ? Math.floor(x / width * count) : Math.round(x / width * (count - 1))))
            },
        },
    }
}

export function CompactTrend({timeline, groups, metric}: {
    timeline: FilteredReport['timeline']; groups: FilteredReport['groups']; metric: string;
}) {
    const colors = useChartColors()
    const [hidden, setHidden] = useState<string[]>([])
    const [selectedDate, setSelectedDate] = useState('')
    const found = timeline.findIndex(day => day.date === selectedDate)
    const index = found < 0 ? Math.max(0, timeline.length - 1) : found
    const keys = groups.map((group, i) => ({id: group.key, label: [group.label, group.context].filter(Boolean).join(' / '), color: colors[i % colors.length]}))
    const visible = groups.filter(group => !hidden.includes(group.key))
    const select = (i: number) => {if (timeline[i]) setSelectedDate(timeline[i].date)}
    const touch = usePlotTouch(timeline.length, select)
    const values = visible.map(group => ({...keys.find(key => key.id === group.key)!, value: Number(group.timeline[timeline[index]?.date]?.[metric]) || 0}))
    return <div className="dash-interactive-chart">
        <ChartKey items={keys} hidden={hidden} onToggle={id => setHidden(old => old.includes(id) ? old.filter(key => key !== id) : [...old, id])}/>
        {!timeline.length || !groups.length ? <DashboardEmpty>داده‌ای برای این محدوده ثبت نشده است.</DashboardEmpty> : !visible.length ? <NoVisibleSeries onReset={() => setHidden([])}/> : <>
            <div className="dash-responsive-chart" dir="ltr" role="img" aria-label="روند ثبت به تفکیک محدوده‌های انتخاب‌شده" {...touch.handlers}>
                <LineChart height={220} margin={lineMargin} skipAnimation
                    xAxis={[{scaleType: 'point', data: timeline.map(day => day.date), valueFormatter: dateLabel}]}
                    yAxis={[{min: 0, tickMinStep: 1, valueFormatter: number}]} grid={{horizontal: true}}
                    series={visible.map(group => ({id: group.key, label: keys.find(key => key.id === group.key)!.label,
                        color: keys.find(key => key.id === group.key)!.color, curve: 'linear', area: visible.length === 1,
                        showMark: timeline.length <= 14, valueFormatter: number,
                        highlightScope: {highlighted: 'series', faded: 'global'},
                        data: timeline.map(day => Number(group.timeline[day.date]?.[metric]) || 0)}))}
                    tooltip={{trigger: 'axis'}} axisHighlight={{x: 'line'}} slotProps={{legend: {hidden: true}}}
                    onAxisClick={(_, point) => {if (point && touch.acceptClick()) select(point.dataIndex)}} onMarkClick={(_, point) => {if (point.dataIndex !== undefined && touch.acceptClick()) select(point.dataIndex)}}/>
            </div>
            <ChartInspector date options={timeline.map(day => ({id: day.date, label: dateLabel(day.date)}))} index={index} onChange={select} values={values}/>
        </>}
    </div>
}

export function CompactDonut({rows, total, label}: {rows: {label: string; count: number}[]; total: number; label: string}) {
    const colors = useChartColors()
    const [selected, setSelected] = useState<string | null>(null)
    const [hovered, setHovered] = useState<string | null>(null)
    const sum = rows.reduce((value, row) => value + row.count, 0)
    const activeIndex = rows.findIndex(row => row.label === (hovered ?? selected))
    const active = rows[activeIndex]
    const percent = (value: number) => number(Math.round(value / Math.max(sum, 1) * 100)) + '٪'
    const choose = (index: number) => {if (rows[index]) setSelected(old => old === rows[index].label ? null : rows[index].label)}
    if (!sum) return <DashboardEmpty>هنوز ملکی برای این بازه ثبت نشده است.</DashboardEmpty>
    return <div className="dash-interactive-chart dash-distribution">
        <div className="dash-pie-layout">
            <div className="dash-donut-plot" dir="ltr" role="img" aria-label="توزیع انواع ملک">
                <PieChart height={220} margin={{left: 4, right: 4, top: 4, bottom: 4}} skipAnimation
                    series={[{id: 'distribution', innerRadius: '70%', outerRadius: '94%', paddingAngle: 3, cornerRadius: 4,
                        data: rows.map((row, i) => ({id: row.label, label: row.label, value: row.count, color: colors[i % colors.length]})),
                        valueFormatter: value => `${number(value.value)} مورد · ${percent(value.value)}`,
                        highlightScope: {highlighted: 'item', faded: 'global'}, faded: {additionalRadius: -3, color: 'gray'}}]}
                    highlightedItem={active ? {seriesId: 'distribution', dataIndex: activeIndex} : null}
                    onHighlightChange={item => setHovered(item?.dataIndex !== undefined ? rows[item.dataIndex]?.label ?? null : null)}
                    onItemClick={(_, item) => choose(item.dataIndex)} slotProps={{legend: {hidden: true}}}/>
                <div className="dash-donut-value" dir="rtl" aria-live="polite"><strong>{number(active ? active.count : total)}</strong><span>{active ? active.label : label}</span>{active && <small>{percent(active.count)} از کل</small>}</div>
            </div>
            <ul className="dash-distribution-key" aria-label="انواع ملک">{rows.map((row, i) => <li key={row.label}>
                <button type="button" aria-pressed={selected === row.label} onClick={() => choose(i)}
                    onMouseEnter={() => setHovered(row.label)} onMouseLeave={() => setHovered(null)} onFocus={() => setHovered(row.label)} onBlur={() => setHovered(null)}>
                    <i style={{background: colors[i % colors.length]}}/><span>{row.label}</span><b>{percent(row.count)}<small>{number(row.count)} مورد</small></b>
                </button>
            </li>)}</ul>
        </div>
        {selected && <Button size="small" onClick={() => {setSelected(null); setHovered(null)}}>نمایش مجموع</Button>}
    </div>
}

export function ComparisonChart({categories, series, label}: {categories: Category[]; series: ChartSeries[]; label: string}) {
    const colors = useChartColors()
    const [hidden, setHidden] = useState<string[]>([])
    const [selected, setSelected] = useState('')
    const found = categories.findIndex(category => category.id === selected)
    const index = found < 0 ? 0 : found
    const keys = series.map((item, i) => ({id: item.id, label: item.label, color: colors[i % colors.length]}))
    const visible = series.filter(item => !hidden.includes(item.id))
    const select = (i: number) => {if (categories[i]) setSelected(categories[i].id)}
    const touch = usePlotTouch(categories.length, select, true)
    const current = series.find(item => item.id === 'current')?.values[index]
    const previous = series.find(item => item.id === 'previous')?.values[index]
    const growth = previous && current !== undefined ? Math.round((current - previous) / previous * 100) : null
    return <div className="dash-interactive-chart">
        <ChartKey items={keys} hidden={hidden} onToggle={id => setHidden(old => old.includes(id) ? old.filter(key => key !== id) : [...old, id])}/>
        {!categories.length ? <DashboardEmpty>داده‌ای برای مقایسه ثبت نشده است.</DashboardEmpty> : !visible.length ? <NoVisibleSeries onReset={() => setHidden([])}/> : <>
            <div className="dash-responsive-chart" dir="ltr" role="img" aria-label={label} {...touch.handlers}>
                <BarChart height={220} margin={barMargin} skipAnimation
                    xAxis={[{scaleType: 'band', data: categories.map(category => category.label), valueFormatter: (value: string, context) => context.location === 'tick' ? shortLabel(value) : value}]}
                    yAxis={[{min: 0, tickMinStep: 1, valueFormatter: number}]} grid={{horizontal: true}}
                    series={visible.map(item => ({id: item.id, label: item.label, data: item.values, color: keys.find(key => key.id === item.id)!.color,
                        valueFormatter: number, highlightScope: {highlighted: 'series', faded: 'global'}}))}
                    slotProps={{legend: {hidden: true}}} tooltip={{trigger: 'axis'}} borderRadius={4}
                    onItemClick={(_, point) => {if (touch.acceptClick()) select(point.dataIndex)}} onAxisClick={(_, point) => {if (point && touch.acceptClick()) select(point.dataIndex)}}/>
            </div>
            <ChartInspector options={categories} index={index} onChange={select} values={visible.map(item => ({...keys.find(key => key.id === item.id)!, value: item.values[index] || 0}))}/>
            {current !== undefined && previous !== undefined && <p className="dash-chart-growth" aria-live="polite">{growth === null ? '—' : growth === 0 ? 'بدون تغییر' : `${number(Math.abs(growth))}٪ ${growth > 0 ? 'افزایش' : 'کاهش'}`}<span>نسبت به دوره قبل</span></p>}
        </>}
    </div>
}

export function PeriodComparison({counts}: {counts: FilteredReport['counts']}) {
    const categories = [{id: 'files', label: 'فایل‌های جدید'}, {id: 'requests', label: 'درخواست‌ها'}, {id: 'contracts', label: 'قراردادها'}]
    return <ComparisonChart label="مقایسه عملکرد با دوره قبل" categories={categories} series={[
        {id: 'current', label: 'دوره جاری', values: categories.map(item => counts[item.id]?.recent || 0)},
        {id: 'previous', label: 'دوره قبل', values: categories.map(item => counts[item.id]?.previous || 0)},
    ]}/>
}
