import {useId, useState, type ReactNode} from 'react'
import {Box, Button, Collapse} from '@mui/material'
import TuneRounded from '@mui/icons-material/TuneRounded'
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded'
import RestartAltRounded from '@mui/icons-material/RestartAltRounded'
import RefreshRounded from '@mui/icons-material/RefreshRounded'
import {useInRouterContext, useLocation} from 'react-router-dom'
import styles from './filterPanel.module.css'
import {ViewSelector, type ViewSelection} from './ViewSelector'

export type FilterPanelProps = {children: ReactNode; onReset: () => void; onRefresh: () => void; refreshing?: boolean; className?: string; view?: ViewSelection; embedded?: boolean; label?: string}

function FilterDisclosure({children, onReset, onRefresh, refreshing = false, view, className = '', embedded = false, label = 'فیلترهای صفحه'}: FilterPanelProps) {
    const [expanded, setExpanded] = useState(false)
    const id = useId()
    const reset = <Box className={styles.footer} sx={{borderColor: 'divider'}}><Button type="button" variant="outlined" onClick={onReset} startIcon={<RestartAltRounded/>}>پاک‌کردن فیلترها</Button></Box>
    const heading = <Box className={styles.heading} sx={{borderColor: 'divider', bgcolor: 'background.paper'}} data-filter-header>
            {embedded ? <span className={styles.embeddedTitle}><TuneRounded/>جستجو و فیلترها</span> : <Button type="button" className={styles.toggle} onClick={() => setExpanded(value => !value)} aria-expanded={expanded} aria-controls={id}
                startIcon={<TuneRounded/>} endIcon={<ExpandMoreRounded className={expanded ? styles.rotated : undefined}/>}>
                جستجو و فیلترها
            </Button>}
            <div className={styles.actions}>{view && <ViewSelector {...view}/>}<Button type="button" className={styles.refresh} variant="outlined" color="primary" onClick={onRefresh} disabled={refreshing} aria-busy={refreshing} startIcon={<RefreshRounded/>}>بازخوانی</Button></div>
        </Box>
    if (embedded) return <Box component="section" aria-label={label} className={`${styles.panel} ${className}`} data-filter-panel data-filter-embedded>{heading}<div className={styles.embeddedBody}>{children}{reset}</div></Box>
    return <Box component="section" aria-label={label} className={`${styles.panel} ${className}`} data-filter-panel>
        {heading}
        <Collapse in={expanded} id={id} aria-hidden={!expanded}>
            <Box className={styles.body} sx={{bgcolor: 'background.paper', borderColor: 'divider'}}>{children}{reset}</Box>
        </Collapse>
    </Box>
}

function RoutedFilterPanel(props: FilterPanelProps) {
    const {pathname} = useLocation()
    return <FilterDisclosure key={pathname} {...props}/>
}

export function FilterPanel(props: FilterPanelProps) {
    const routed = useInRouterContext()
    return routed ? <RoutedFilterPanel {...props}/> : <FilterDisclosure {...props}/>
}
