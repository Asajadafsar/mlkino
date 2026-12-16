import {useId} from 'react'
import {Box, FormControl, MenuItem, Pagination as MuiPagination, PaginationItem, Select, Typography, useMediaQuery, useTheme} from '@mui/material'
import type {PaginationProps} from '@mui/material/Pagination'
import type {CSSProperties, ReactNode} from 'react'
import styles from './panelPagination.module.css'

export type PanelPaginationProps = Omit<PaginationProps, 'renderItem'> & {
    total?: number
    pageSize?: number
    pageSizeOptions?: number[]
    onPageSizeChange?: (size: number) => void
    itemLabel?: string
    summary?: ReactNode
    hasNext?: boolean
}
const number = (value: number) => value.toLocaleString('fa-IR')
const itemLabel: NonNullable<PaginationProps['getItemAriaLabel']> = (type, page, selected) => {
    if (type === 'page') return `${selected ? 'صفحهٔ فعلی، ' : ''}صفحهٔ ${number(page || 1)}`
    return {first: 'صفحهٔ اول', last: 'صفحهٔ آخر', previous: 'صفحهٔ قبل', next: 'صفحهٔ بعد'}[type]
}

/** One-based pages; callers retain control of fetching, URL state and page-size resets. */
export function PanelPagination({total, pageSize, pageSizeOptions, onPageSizeChange, itemLabel: noun = 'مورد', summary, hasNext,
    page = 1, count = 1, disabled = false, className = '', sx, getItemAriaLabel = itemLabel,
    showFirstButton = false, showLastButton = false, ...props}: PanelPaginationProps) {
    const theme = useTheme(), sizeId = useId()
    const compact = useMediaQuery(theme.breakpoints.down('sm'))
    const pages = Number.isFinite(count) ? Math.max(1, Math.ceil(count)) : 1
    const cursor = typeof hasNext === 'boolean'
    const current = Number.isFinite(page) ? Math.min(cursor ? Infinity : pages, Math.max(1, Math.floor(page))) : 1
    const knownTotal = typeof total === 'number' && Number.isFinite(total) && total >= 0
    const from = knownTotal && total > 0 && pageSize ? Math.min((current - 1) * pageSize + 1, total) : 0
    const to = knownTotal && pageSize ? Math.min(current * pageSize, total) : 0
    const options = Array.from(new Set([...(pageSizeOptions || []), ...(pageSize ? [pageSize] : [])])).filter(n => n > 0)
    const colors = {'--paging-surface': theme.palette.background.paper, '--paging-text': theme.palette.text.primary,
        '--paging-muted': theme.palette.text.secondary, '--paging-line': theme.palette.divider,
        '--paging-primary': theme.palette.primary.main, '--paging-contrast': theme.palette.primary.contrastText,
        '--paging-background': theme.palette.background.default} as CSSProperties
    return <Box component="section" aria-label="کنترل صفحه‌بندی" className={`${styles.root} ${className}`} style={colors} sx={sx}>
        <div className={styles.summary}>
            <Typography component="div" className={styles.range}>{summary ?? (knownTotal ? <>
                {pageSize && total > 0 ? <>نمایش <strong>{number(from)} تا {number(to)}</strong> از </> : ''}
                <strong>{number(total)}</strong> {noun}
            </> : 'مرور نتایج')}</Typography>
            <Typography component="span" className={styles.position}>صفحهٔ {number(current)}{!cursor && <> از {number(pages)}</>}</Typography>
        </div>
        {cursor ? <nav className={styles.navigation} aria-label={props['aria-label'] || 'صفحه‌بندی نتایج'}><ul className="MuiPagination-ul">
            <li><PaginationItem type="previous" aria-label="صفحهٔ قبل" disabled={disabled || current === 1} onClick={event => props.onChange?.(event, current - 1)}/></li>
            <li><PaginationItem type="page" page={number(current)} selected aria-current="page" aria-label={`صفحهٔ فعلی، صفحهٔ ${number(current)}`} disabled={disabled}/></li>
            <li><PaginationItem type="next" aria-label="صفحهٔ بعد" disabled={disabled || !hasNext} onClick={event => props.onChange?.(event, current + 1)}/></li>
        </ul></nav> : <MuiPagination {...props} className={styles.navigation} aria-label={props['aria-label'] || 'صفحه‌بندی نتایج'}
            page={current} count={pages} disabled={disabled} shape="rounded" color="primary"
            boundaryCount={1} siblingCount={compact ? 0 : 1} showFirstButton={!compact && showFirstButton} showLastButton={!compact && showLastButton}
            getItemAriaLabel={getItemAriaLabel}
            renderItem={item => <PaginationItem {...item} aria-current={item.selected ? 'page' : undefined} page={item.type === 'page' && item.page ? number(item.page) : item.page}/>}/>}
        {pageSize && onPageSizeChange && <div className={styles.size}>
            <Typography component="label" id={sizeId}>تعداد در صفحه</Typography>
            <FormControl size="small"><Select labelId={sizeId} value={pageSize} disabled={disabled}
                onChange={event => onPageSizeChange(Number(event.target.value))}>
                {options.map(value => <MenuItem key={value} value={value}>{number(value)}</MenuItem>)}
            </Select></FormControl>
        </div>}
    </Box>
}
