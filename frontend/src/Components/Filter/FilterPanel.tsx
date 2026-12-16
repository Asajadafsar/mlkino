import {useId, useState, type ReactNode} from 'react'
import {Box, Button, Collapse} from '@mui/material'
import TuneRounded from '@mui/icons-material/TuneRounded'
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded'
import {useInRouterContext, useLocation} from 'react-router-dom'
import styles from './filterPanel.module.css'
import {ViewSelector, type ViewSelection} from './ViewSelector'

export type FilterPanelProps = {children: ReactNode; title?: string; actions?: ReactNode; className?: string; view?: ViewSelection; embedded?: boolean}

function FilterDisclosure({children, title = 'جستجو و فیلترها', actions, view, className = '', embedded = false}: FilterPanelProps) {
    const [expanded, setExpanded] = useState(false)
    const id = useId()
    if (embedded) return <Box className={`${styles.panel} ${className}`} data-filter-panel data-filter-embedded><div className={styles.embeddedBody}>{children}</div></Box>
    return <Box className={`${styles.panel} ${className}`} data-filter-panel>
        <Box className={styles.heading} sx={{borderColor: 'divider', bgcolor: 'background.paper'}}>
            <Button className={styles.toggle} onClick={() => setExpanded(value => !value)} aria-expanded={expanded} aria-controls={id}
                startIcon={<TuneRounded/>} endIcon={<ExpandMoreRounded className={expanded ? styles.rotated : undefined}/>}>
                {title}
            </Button>
            {(actions || view) && <div className={styles.actions}>{actions}{view && <ViewSelector {...view}/>}</div>}
        </Box>
        <Collapse in={expanded} id={id} aria-hidden={!expanded}>
            <Box className={styles.body} sx={{bgcolor: 'background.paper', borderColor: 'divider'}}>{children}</Box>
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
