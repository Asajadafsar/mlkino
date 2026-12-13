import {useId, useState, type ReactNode} from 'react'
import {Box, Button, Collapse} from '@mui/material'
import TuneRounded from '@mui/icons-material/TuneRounded'
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded'
import {useInRouterContext, useLocation} from 'react-router-dom'
import styles from './filterPanel.module.css'

type Props = {children: ReactNode; title?: string; actions?: ReactNode; className?: string}

function FilterDisclosure({children, title = 'جستجو و فیلترها', actions, className = ''}: Props) {
    const [expanded, setExpanded] = useState(false)
    const id = useId()
    return <Box className={`${styles.panel} ${className}`} data-filter-panel>
        <Box className={styles.heading} sx={{borderColor: 'divider', bgcolor: 'background.paper'}}>
            <Button className={styles.toggle} onClick={() => setExpanded(value => !value)} aria-expanded={expanded} aria-controls={id}
                startIcon={<TuneRounded/>} endIcon={<ExpandMoreRounded className={expanded ? styles.rotated : undefined}/>}>
                {title}
            </Button>
            {actions && <div className={styles.actions}>{actions}</div>}
        </Box>
        <Collapse in={expanded} id={id} aria-hidden={!expanded}>
            <div className={styles.body}>{children}</div>
        </Collapse>
    </Box>
}

function RoutedFilterPanel(props: Props) {
    const {pathname} = useLocation()
    return <FilterDisclosure key={pathname} {...props}/>
}

export function FilterPanel(props: Props) {
    const routed = useInRouterContext()
    return routed ? <RoutedFilterPanel {...props}/> : <FilterDisclosure {...props}/>
}
