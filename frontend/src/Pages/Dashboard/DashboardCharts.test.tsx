import '@testing-library/jest-dom'
import {fireEvent, render, screen, within} from '@testing-library/react'
import {CompactTrend, CompactDonut, ComparisonChart, PeriodComparison} from './DashboardCharts'

const mockLine = jest.fn(), mockBar = jest.fn(), mockPie = jest.fn()
jest.mock('@mui/x-charts/LineChart', () => ({LineChart: (props: any) => {
    mockLine(props)
    return <button onClick={() => props.onAxisClick({}, {dataIndex: 0})}>انتخاب نقطه خطی</button>
}}))
jest.mock('@mui/x-charts/BarChart', () => ({BarChart: (props: any) => {
    mockBar(props)
    return <button onClick={() => props.onItemClick({}, {dataIndex: 1, seriesId: 'current'})}>انتخاب ستون</button>
}}))
jest.mock('@mui/x-charts/PieChart', () => ({PieChart: (props: any) => {
    mockPie(props)
    return <button onClick={() => props.onItemClick({}, {dataIndex: 1, seriesId: 'distribution'})}>انتخاب بخش دایره</button>
}}))
const timeline = [{date: '2026-12-23', files: 1}, {date: '2026-12-24', files: 3}]
const groups = [
    {key: 'qom', label: 'قم', context: '', totals: {}, recent: {}, previous: {}, timeline: {'2026-12-23': {files: 1}, '2026-12-24': {files: 3}}},
    {key: 'tehran', label: 'تهران', context: '', totals: {}, recent: {}, previous: {}, timeline: {'2026-12-23': {files: 2}, '2026-12-24': {files: 4}}},
]
const control = (label: string) => screen.getByRole('combobox', {name: new RegExp(label)})
const selectedValue = (label: string) => control(label).closest('.MuiFormControl-root')?.querySelector('input')?.value
const last = (mock: jest.Mock) => mock.mock.calls[mock.mock.calls.length - 1][0]
beforeEach(() => jest.clearAllMocks())

test('trend uses real daily counts and pointer or date navigation updates the persistent readout', () => {
    render(<CompactTrend timeline={timeline} groups={groups} metric="files"/>)
    const values = within(screen.getByLabelText('مقادیر نقطه انتخاب‌شده'))
    expect(values.getByText('۳')).toBeVisible()
    expect(values.getByText('۴')).toBeVisible()
    expect(last(mockLine).series.map((row: any) => row.data)).toEqual([[1, 3], [2, 4]])
    fireEvent.click(screen.getByRole('button', {name: 'انتخاب نقطه خطی'}))
    expect(selectedValue('روز نمودار')).toBe('2026-12-23')
    expect(values.getByText('۱')).toBeVisible()
    fireEvent.click(screen.getByRole('button', {name: 'نقطه بعدی'}))
    expect(values.getByText('۳')).toBeVisible()
    expect(last(mockLine).tooltip.trigger).toBe('axis')
    expect(last(mockLine).width).toBeUndefined()
})

test('legend toggles series without refetching or losing their identity and can recover from hiding all', () => {
    render(<CompactTrend timeline={timeline} groups={groups} metric="files"/>)
    fireEvent.click(screen.getByRole('button', {name: 'قم', exact: true}))
    expect(screen.getByRole('button', {name: 'قم', exact: true})).toHaveAttribute('aria-pressed', 'false')
    expect(last(mockLine).series.map((row: any) => row.id)).toEqual(['tehran'])
    fireEvent.click(screen.getByRole('button', {name: 'تهران', exact: true}))
    expect(screen.getByText('یک سری را برای نمایش انتخاب کنید.')).toBeVisible()
    fireEvent.click(screen.getByRole('button', {name: 'نمایش همه سری‌ها'}))
    expect(last(mockLine).series).toHaveLength(2)
})

test('date selection remains valid after filtering the timeline and missing day values stay zero', () => {
    const {rerender} = render(<CompactTrend timeline={timeline} groups={groups} metric="files"/>)
    fireEvent.mouseDown(control('روز نمودار'))
    fireEvent.click(screen.getAllByRole('option')[0])
    rerender(<CompactTrend timeline={[{date: '2026-12-25'}]} groups={groups} metric="files"/>)
    expect(selectedValue('روز نمودار')).toBe('2026-12-25')
    expect(last(mockLine).series[0].data).toEqual([0])
    expect(screen.getByRole('button', {name: 'نقطه قبلی'})).toBeDisabled()
    expect(screen.getByRole('button', {name: 'نقطه بعدی'})).toBeDisabled()
})

test('a chart event without a specific point cannot clear the selected day', () => {
    render(<CompactTrend timeline={timeline} groups={groups} metric="files"/>)
    last(mockLine).onMarkClick({}, {seriesId: 'qom'})
    last(mockLine).onAxisClick({}, null)
    expect(selectedValue('روز نمودار')).toBe('2026-12-24')
})

function pointer(element: HTMLElement, type: string, x: number, y: number) {
    const event = new MouseEvent(type, {bubbles: true, clientX: x, clientY: y})
    Object.defineProperties(event, {pointerType: {value: 'touch'}, pointerId: {value: 1}})
    fireEvent(element, event)
}
test('a touch tap selects the nearest day and the following synthetic click cannot override it', () => {
    render(<CompactTrend timeline={timeline} groups={groups} metric="files"/>)
    const plot = screen.getByRole('img', {name: 'روند ثبت به تفکیک محدوده‌های انتخاب‌شده'})
    plot.getBoundingClientRect = () => ({left: 0, top: 0, width: 300, height: 220} as DOMRect)
    pointer(plot, 'pointerdown', 50, 80)
    pointer(plot, 'pointerup', 50, 80)
    expect(selectedValue('روز نمودار')).toBe('2026-12-23')
    last(mockLine).onAxisClick({}, {dataIndex: 1})
    expect(selectedValue('روز نمودار')).toBe('2026-12-23')
})

test('scrolling and pointer cancellation never select a chart point', () => {
    render(<CompactTrend timeline={timeline} groups={groups} metric="files"/>)
    const plot = screen.getByRole('img', {name: 'روند ثبت به تفکیک محدوده‌های انتخاب‌شده'})
    plot.getBoundingClientRect = () => ({left: 0, top: 0, width: 300, height: 220} as DOMRect)
    pointer(plot, 'pointerdown', 50, 80)
    pointer(plot, 'pointermove', 50, 120)
    pointer(plot, 'pointerup', 50, 120)
    expect(selectedValue('روز نمودار')).toBe('2026-12-24')
    pointer(plot, 'pointerdown', 50, 80)
    pointer(plot, 'pointercancel', 50, 80)
    pointer(plot, 'pointerup', 50, 80)
    expect(selectedValue('روز نمودار')).toBe('2026-12-24')
})

test('distribution includes every category and lets legend and arc clicks pin actual values', () => {
    const rows = ['آپارتمان', 'ویلا', 'زمین', 'باغ', 'مغازه', 'دفتر', 'سوله'].map((label, index) => ({label, count: index + 1}))
    render(<CompactDonut rows={rows} total={28} label="ملک ثبت‌شده"/>)
    expect(within(screen.getByRole('list', {name: 'انواع ملک'})).getAllByRole('button')).toHaveLength(7)
    fireEvent.click(screen.getByRole('button', {name: /سوله/}))
    expect(screen.getByRole('button', {name: /سوله/})).toHaveAttribute('aria-pressed', 'true')
    expect(last(mockPie).highlightedItem.dataIndex).toBe(6)
    fireEvent.click(screen.getByRole('button', {name: 'انتخاب بخش دایره'}))
    expect(screen.getByRole('button', {name: /ویلا/})).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', {name: 'نمایش مجموع'}))
    expect(last(mockPie).highlightedItem).toBeNull()
    expect(last(mockPie).series[0].valueFormatter({value: 7})).toBe('۷ مورد · ۲۵٪')
    expect(last(mockPie).width).toBeUndefined()
})

test('zero distribution and empty timeline use the shared empty state', () => {
    const {unmount} = render(<CompactDonut rows={[{label: 'آپارتمان', count: 0}]} total={0} label="ملک"/>)
    expect(screen.getByText('هنوز ملکی برای این بازه ثبت نشده است.')).toBeVisible()
    expect(mockPie).not.toHaveBeenCalled()
    unmount()
    render(<CompactTrend timeline={[]} groups={[]} metric="files"/>)
    expect(screen.getByText('داده‌ای برای این محدوده ثبت نشده است.')).toBeVisible()
})

test('period comparison shares an honest count axis and both periods remain inspectable', () => {
    render(<PeriodComparison counts={{files: {total: 120, recent: 100, previous: 20}, requests: {total: 8, recent: 5, previous: 3}, contracts: {total: 2, recent: 1, previous: 1}}}/>)
    expect(last(mockBar).series.map((row: any) => row.data)).toEqual([[100, 5, 1], [20, 3, 1]])
    fireEvent.click(screen.getByRole('button', {name: 'انتخاب ستون'}))
    expect(selectedValue('گروه نمودار')).toBe('requests')
    const values = within(screen.getByLabelText('مقادیر نقطه انتخاب‌شده'))
    expect(values.getByText('۵')).toBeVisible()
    expect(values.getByText('۳')).toBeVisible()
    expect(screen.getByText('۶۷٪ افزایش')).toBeVisible()
    fireEvent.click(screen.getByRole('button', {name: 'دوره قبل', exact: true}))
    expect(last(mockBar).series).toHaveLength(1)
    expect(last(mockBar).width).toBeUndefined()
})

test('region inspector keeps full labels even when axis labels are abbreviated', () => {
    const label = 'منطقه یک / شهر طولانی برای بررسی'
    render(<ComparisonChart label="مقایسه مناطق" categories={[{id: 'region', label}]} series={[{id: 'current', label: 'دوره جاری', values: [9]}]}/>)
    fireEvent.mouseDown(control('گروه نمودار'))
    expect(screen.getByRole('option', {name: label})).toBeInTheDocument()
    expect(last(mockBar).xAxis[0].valueFormatter(label, {location: 'tooltip'})).toBe(label)
    expect(last(mockBar).xAxis[0].valueFormatter(label, {location: 'tick'})).toContain('…')
})
